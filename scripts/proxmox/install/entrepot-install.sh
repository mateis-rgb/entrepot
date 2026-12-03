#!/usr/bin/env bash
# L'Entrepôt — installation DANS le LXC (Debian 12), exécuté par pct exec
# Power of 10 (shell) : set -euo pipefail, fonctions < 60 lignes, local, retours vérifiés, boucles bornées
set -euo pipefail

REPO="${REPO:-https://github.com/mateis-rgb/entrepot.git}"
BRANCH="${BRANCH:-master}"
APP_DIR="/opt/entrepot"
ENV_FILE="$APP_DIR/backend/.env"

R() { printf '\033[32m[OK]\033[0m %s\n' "$*"; }
D() { printf '\033[34m>>\033[0m %s\n' "$*"; }
DIE() { printf '\033[31m[ERR]\033[0m %s\n' "$*" >&2; exit 1; }

# Détection root : si root, on exécute via runuser (pas de sudo, absent d'un LXC frais)
IS_ROOT=false
if [ "$(id -u)" -eq 0 ]; then IS_ROOT=true; fi

as_user() { # as_user <user> <commande...> — root: runuser, sinon exécution directe (on suppose le bon user)
    local u="$1"
    shift
    if [ "$IS_ROOT" = true ]; then
        runuser -u "$u" -- "$@"
    else
        "$@"
    fi
}

install_packages() {
    D "Mise à jour apt + paquets système"
    apt-get update -qq || DIE "apt-get update a échoué"
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq \
        postgresql nginx git curl openssl ca-certificates ufw build-essential \
        || DIE "installation des paquets a échoué"
    R "Paquets installés"
}

install_node20() {
    if command -v node >/dev/null 2>&1 && [ "$(node -v | cut -d. -f1 | tr -d v)" -ge 20 ]; then
        R "Node $(node -v) déjà présent"
        return
    fi
    D "Installation de Node.js 20 (NodeSource)"
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - || DIE "NodeSource a échoué"
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq nodejs || DIE "install nodejs a échoué"
    R "Node $(node -v) installé"
}

create_db() {
    D "Création de la base PostgreSQL"
    local db_pass
    db_pass="$(openssl rand -hex 16)"
    as_user postgres psql -v ON_ERROR_STOP=1 -c "CREATE USER entrepot WITH PASSWORD '$db_pass';" \
        || as_user postgres psql -c "ALTER USER entrepot WITH PASSWORD '$db_pass';"
    as_user postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE entrepot OWNER entrepot;" \
        || D "La base existe déjà, on continue"
    printf '%s' "$db_pass" > /tmp/.entrepot_db_pass
    chmod 600 /tmp/.entrepot_db_pass
    R "Base entrepot créée"
}

write_env() {
    D "Génération des secrets + .env backend (chmod 600)"
    local db_pass session_secret admin_pass master_key
    db_pass="$(cat /tmp/.entrepot_db_pass)"
    session_secret="$(openssl rand -hex 32)"
    admin_pass="$(openssl rand -base64 18 | tr -d '/+=')"
    master_key="$(openssl rand -hex 32)"
    umask 077
    cat > "$ENV_FILE" <<EOF
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://entrepot:${db_pass}@localhost:5432/entrepot
SESSION_SECRET=${session_secret}
ADMIN_EMAIL=admin@entrepot.local
ADMIN_PASSWORD=${admin_pass}
UPLOAD_DIR=${APP_DIR}/backend/uploads
BACKUP_DIR=${APP_DIR}/backend/backups
STORAGE_MASTER_KEY=${master_key}
HTTPS=false
CORS_ORIGIN=http://localhost
EOF
    chmod 600 "$ENV_FILE"
    [ "$IS_ROOT" = true ] && chown entrepot:entrepot "$ENV_FILE"
    rm -f /tmp/.entrepot_db_pass
    printf '%s' "$admin_pass" > /tmp/.entrepot_admin_pass
    chmod 600 /tmp/.entrepot_admin_pass
    R ".env généré (secrets aléatoires)"
}

clone_repo() {
    D "Clone du dépôt $REPO (branche $BRANCH)"
    as_user entrepot git clone --depth 1 --branch "$BRANCH" "$REPO" "$APP_DIR" \
        || DIE "git clone a échoué (repo/branch ?)"
    chown -R entrepot:entrepot "$APP_DIR"
    R "Dépôt cloné dans $APP_DIR"
}

build_backend() {
    D "Install + build backend"
    cd "$APP_DIR/backend"
    as_user entrepot npm ci --no-audit --no-fund || DIE "npm ci backend a échoué"
    as_user entrepot npx prisma generate || DIE "prisma generate a échoué"
    as_user entrepot npx prisma migrate deploy || DIE "prisma migrate deploy a échoué (DATABASE_URL dans .env ?)"
    as_user entrepot npm run build || DIE "build backend a échoué"
    R "Backend buildé (dist/)"
}

build_frontend() {
    D "Build frontend (Vite)"
    cd "$APP_DIR/frontend"
    as_user entrepot npm ci --no-audit --no-fund || DIE "npm ci frontend a échoué"
    as_user entrepot npm run build || DIE "build frontend a échoué"
    R "Frontend buildé (dist/)"
}

setup_systemd() {
    D "Service systemd entrepot-backend"
    cat > /etc/systemd/system/entrepot-backend.service <<EOF
[Unit]
Description=L'Entrepot backend (API)
After=network.target postgresql.service

[Service]
Type=simple
User=entrepot
WorkingDirectory=${APP_DIR}/backend
EnvironmentFile=${ENV_FILE}
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
    systemctl daemon-reload
    systemctl enable --now entrepot-backend || DIE "démarrage du service a échoué"
    R "entrepot-backend actif"
}

setup_nginx() {
    D "Configuration nginx (reverse proxy + SPA)"
    cat > /etc/nginx/sites-available/entrepot <<'EOF'
server {
    listen 80 default_server;
    server_name _;
    root /opt/entrepot/frontend/dist;
    index index.html;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options DENY always;
    add_header Referrer-Policy no-referrer always;

    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 300s;
        client_max_body_size 50m;
    }

    location /uploads/ {
        proxy_pass http://127.0.0.1:3001;
        client_max_body_size 50m;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
EOF
    ln -sf /etc/nginx/sites-available/entrepot /etc/nginx/sites-enabled/entrepot
    rm -f /etc/nginx/sites-enabled/default
    nginx -t || DIE "nginx -t a échoué"
    systemctl enable --now nginx
    R "nginx actif"
}

setup_firewall() {
    D "Pare-feu ufw (22, 80, 443)"
    ufw allow OpenSSH >/dev/null 2>&1 || true
    ufw allow 80/tcp >/dev/null 2>&1 || true
    ufw allow 443/tcp >/dev/null 2>&1 || true
    ufw --force enable >/dev/null 2>&1 || D "ufw non activé (conteneur sans droits ?)"
    R "Pare-feu configuré"
}

wait_backend() {
    D "Attente du démarrage de l'API (max 60s)"
    local i
    for i in $(seq 1 60); do
        if curl -fsS -o /dev/null http://127.0.0.1:3001/health 2>/dev/null; then
            R "API en ligne"
            return 0
        fi
        sleep 1
    done
    DIE "L'API ne répond pas sur :3001/health après 60s (voir journalctl -u entrepot-backend)"
}

main() {
    if [ "$IS_ROOT" = false ] && [ "$(id -un)" != "entrepot" ]; then
        DIE "Lancer en root (pct exec) ou en tant qu'utilisateur entrepot — pas en tant que $(id -un)"
    fi
    install_packages
    install_node20
    id entrepot >/dev/null 2>&1 || useradd -r -m -d "$APP_DIR" -s /usr/sbin/nologin entrepot
    clone_repo
    create_db
    write_env # avant migrate deploy : DATABASE_URL doit exister
    build_backend
    build_frontend
    setup_systemd
    setup_nginx
    setup_firewall
    wait_backend
    D "Installation terminée"
}

main "$@"
