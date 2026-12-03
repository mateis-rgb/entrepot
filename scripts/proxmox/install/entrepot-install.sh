#!/usr/bin/env bash
# L'Entrepôt — installation DANS le LXC (Debian 12 ou 13), exécuté par pct exec
# Robuste pour installations fraîches : pas de sudo (runuser), Node via tarball officiel,
# PostgreSQL via pg_ctlcluster, idempotent (relançable sans régénérer les secrets).
# Power of 10 (shell) : set -euo pipefail, fonctions < 60 lignes, local, retours vérifiés, boucles bornées
set -euo pipefail

REPO="${REPO:-https://github.com/mateis-rgb/entrepot.git}"
BRANCH="${BRANCH:-master}"
APP_DIR="/opt/entrepot"
ENV_FILE="$APP_DIR/backend/.env"
NODE_VERSION="${NODE_VERSION:-v22.14.0}"
FORCE_REGEN="${FORCE_REGEN:-0}" # 1 = régénérer les secrets même si .env existe

R() { printf '\033[32m[OK]\033[0m %s\n' "$*"; }
D() { printf '\033[34m>>\033[0m %s\n' "$*"; }
DIE() { printf '\033[31m[ERR]\033[0m %s\n' "$*" >&2; exit 1; }

IS_ROOT=false
if [ "$(id -u)" -eq 0 ]; then IS_ROOT=true; fi

as_user() { # as_user <user> <cmd...> — root: runuser avec HOME propre (sans -l, HOME resterait /root), sinon direct
    local u="$1"
    shift
    if [ "$IS_ROOT" = true ]; then
        local home
        home="$(getent passwd "$u" | cut -d: -f6)"
        runuser -u "$u" -- env HOME="$home" "$@"
    else
        "$@"
    fi
}

check_user() {
    if [ "$IS_ROOT" = false ] && [ "$(id -un)" != "entrepot" ]; then
        DIE "Lancer en root (pct exec) ou en tant qu'utilisateur entrepot — pas en tant que $(id -un)"
    fi
    command -v apt-get >/dev/null 2>&1 || DIE "Pas un système Debian/Ubuntu (apt-get introuvable)"
}

install_packages() {
    D "apt update + paquets système"
    apt-get update -qq || DIE "apt-get update a échoué"
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq \
        postgresql postgresql-client nginx git curl openssl ca-certificates ufw xz-utils \
        || DIE "installation des paquets a échoué"
    R "Paquets installés"
}

install_node() { # Node via tarball officiel (indépendant des repos NodeSource)
    if command -v node >/dev/null 2>&1 && [ "$(node -v | cut -d. -f1 | tr -d v)" -ge 20 ]; then
        R "Node $(node -v) déjà présent"
        return 0
    fi
    D "Téléchargement de Node.js $NODE_VERSION (tarball officiel)"
    local url="/tmp/node.tar.xz"
    curl -fsSL "https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-x64.tar.xz" -o "$url" \
        || DIE "Téléchargement de Node a échoué"
    tar -xJf "$url" -C /tmp || DIE "Extraction de Node a échoué"
    mv "/tmp/node-${NODE_VERSION}-linux-x64" /usr/local/lib/nodejs
    ln -sf /usr/local/lib/nodejs/bin/node /usr/local/bin/node
    ln -sf /usr/local/lib/nodejs/bin/npm /usr/local/bin/npm
    ln -sf /usr/local/lib/nodejs/bin/npx /usr/local/bin/npx
    rm -f "$url"
    R "Node $(node -v) installé"
}

setup_postgres() { # démarre le cluster même sans systemd actif
    local pg_ver
    pg_ver="$(ls /etc/postgresql 2>/dev/null | head -1)"
    [ -n "$pg_ver" ] || DIE "Aucun cluster PostgreSQL trouvé dans /etc/postgresql"
    pg_ctlcluster "$pg_ver" main start 2>/dev/null || systemctl start postgresql || DIE "PostgreSQL ne démarre pas"
    systemctl enable postgresql >/dev/null 2>&1 || true
    R "PostgreSQL $pg_ver démarré"
}

create_db() { # idempotent : ne recrée pas user/base si existants
    D "Base PostgreSQL entrepot"
    local db_pass
    if [ -f /tmp/.entrepot_db_pass ]; then
        db_pass="$(cat /tmp/.entrepot_db_pass)"
    else
        db_pass="$(openssl rand -hex 16)"
        printf '%s' "$db_pass" > /tmp/.entrepot_db_pass
        chmod 600 /tmp/.entrepot_db_pass
    fi
    local has_user
    has_user="$(as_user postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='entrepot'")"
    if [ "$has_user" != "1" ]; then
        as_user postgres psql -v ON_ERROR_STOP=1 -c "CREATE USER entrepot WITH PASSWORD '$db_pass';" \
            || DIE "CREATE USER a échoué"
    fi
    local has_db
    has_db="$(as_user postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='entrepot'")"
    if [ "$has_db" != "1" ]; then
        as_user postgres createdb -O entrepot entrepot || DIE "createdb a échoué"
    fi
    R "Base entrepot prête"
}

clone_or_pull() { # idempotent ; APP_DIR doit être vide ou déjà un clone
    if [ -d "$APP_DIR/.git" ]; then
        D "Dépôt existant : pull $BRANCH"
        as_user entrepot git -C "$APP_DIR" fetch --depth 1 origin "$BRANCH" || DIE "git fetch a échoué"
        as_user entrepot git -C "$APP_DIR" checkout "$BRANCH" || DIE "git checkout a échoué"
        as_user entrepot git -C "$APP_DIR" reset --hard "origin/$BRANCH" || DIE "git reset a échoué"
    else
        if [ -d "$APP_DIR" ] && [ -n "$(ls -A "$APP_DIR" 2>/dev/null)" ]; then
            DIE "$APP_DIR existe et n'est pas vide — le vider (rm -rf $APP_DIR/*) ou changer APP_DIR"
        fi
        mkdir -p "$APP_DIR"
        [ "$IS_ROOT" = true ] && chown entrepot:entrepot "$APP_DIR"
        D "Clone $REPO (branche $BRANCH)"
        as_user entrepot git clone --depth 1 --branch "$BRANCH" "$REPO" "$APP_DIR" || DIE "git clone a échoué"
    fi
    [ "$IS_ROOT" = true ] && chown -R entrepot:entrepot "$APP_DIR"
    # nginx (www-data) doit pouvoir traverser APP_DIR : home useradd peut être en 750 sur trixie
    [ "$IS_ROOT" = true ] && chmod 755 "$APP_DIR"
    R "Dépôt à jour dans $APP_DIR"
}

write_env() { # ne régénère PAS les secrets si .env existe (sauf FORCE_REGEN=1)
    if [ -f "$ENV_FILE" ] && [ "$FORCE_REGEN" != "1" ]; then
        D ".env existant conservé (FORCE_REGEN=1 pour régénérer)"
        [ "$IS_ROOT" = true ] && chown entrepot:entrepot "$ENV_FILE"
        return 0
    fi
    D "Génération des secrets + .env (chmod 600)"
    local db_pass session_secret admin_pass master_key
    db_pass="$(cat /tmp/.entrepot_db_pass)"
    session_secret="$(openssl rand -hex 32)"
    admin_pass="$(openssl rand -base64 18 | tr -d '/+=')"
    master_key="$(openssl rand -hex 32)"
    ( umask 077 # .env en 600 uniquement — pas de fuite du umask sur le reste du script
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
    )
    chmod 600 "$ENV_FILE"
    [ "$IS_ROOT" = true ] && chown entrepot:entrepot "$ENV_FILE"
    printf '%s' "$admin_pass" > /tmp/.entrepot_admin_pass
    chmod 600 /tmp/.entrepot_admin_pass
    R ".env généré"
}

build_backend() {
    D "npm ci + prisma + build backend"
    cd "$APP_DIR/backend"
    as_user entrepot npm ci --no-audit --no-fund || DIE "npm ci backend a échoué"
    as_user entrepot npx prisma generate || DIE "prisma generate a échoué"
    as_user entrepot npx prisma migrate deploy || DIE "prisma migrate deploy a échoué"
    as_user entrepot npm run build || DIE "build backend a échoué"
    R "Backend buildé"
}

build_frontend() {
    D "npm ci + build frontend"
    cd "$APP_DIR/frontend"
    as_user entrepot npm ci --no-audit --no-fund || DIE "npm ci frontend a échoué"
    as_user entrepot npm run build || DIE "build frontend a échoué"
    # le dist doit être lisible par nginx (www-data) : umask restrictif éventuel → a+rX défensif
    [ "$IS_ROOT" = true ] && chmod -R a+rX "$APP_DIR/frontend/dist"
    R "Frontend buildé"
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
ExecStart=/usr/local/bin/node dist/index.js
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
    D "nginx (reverse proxy + SPA)"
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
    systemctl enable nginx >/dev/null 2>&1 || true
    # enable --now ne recharge PAS la conf si nginx tourne déjà (démarré par le paquet) → reload explicite
    if systemctl is-active --quiet nginx; then
        systemctl reload nginx || DIE "nginx reload a échoué"
    else
        systemctl start nginx || DIE "nginx ne démarre pas"
    fi
    sleep 1
    # vérif que www-data peut lire le build (sinon 403) et que nginx sert bien l'app
    as_user www-data cat "$APP_DIR/frontend/dist/index.html" >/dev/null 2>&1 \
        || DIE "www-data ne peut pas lire $APP_DIR/frontend/dist (permissions ?) — faire: chmod 755 $APP_DIR"
    curl -fsS http://127.0.0.1/ 2>/dev/null | grep -qi "entrepot" || DIE "nginx ne sert pas l'app (page par défaut ?) — voir /etc/nginx/sites-enabled/"
    R "nginx actif et sert l'app"
}

setup_firewall() { # best-effort : ufw peut échouer dans un conteneur non privilégié
    D "Pare-feu ufw (22, 80, 443) — best effort"
    ufw allow OpenSSH >/dev/null 2>&1 || true
    ufw allow 80/tcp >/dev/null 2>&1 || true
    ufw allow 443/tcp >/dev/null 2>&1 || true
    ufw --force enable >/dev/null 2>&1 || D "ufw non activé (conteneur non privilégié ?) — ports ouverts au niveau PVE"
    R "Pare-feu configuré"
}

wait_backend() { # boucle bornée : max 60s
    D "Attente de l'API (max 60s)"
    local i
    for i in $(seq 1 60); do
        if curl -fsS -o /dev/null http://127.0.0.1:3001/health 2>/dev/null; then
            R "API en ligne"
            return 0
        fi
        sleep 1
    done
    DIE "API muette sur :3001/health — voir: journalctl -u entrepot-backend -n 100"
}

main() {
    check_user
    install_packages
    install_node
    # home par défaut (/home/entrepot, pour le cache npm) — PAS dans APP_DIR, sinon le clone échoue
    id entrepot >/dev/null 2>&1 || useradd -r -m -s /usr/sbin/nologin entrepot
    setup_postgres
    clone_or_pull
    create_db
    write_env # avant migrate deploy
    build_backend
    build_frontend
    setup_systemd
    setup_nginx
    setup_firewall
    wait_backend
    D "Installation terminée"
}

main "$@"
