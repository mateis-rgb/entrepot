# Déploiement Proxmox VE (LXC) — style community-scripts

Deux scripts, à exécuter **sur l'hôte Proxmox VE en root** :

```
scripts/proxmox/
├── ct/entrepot.sh            # crée le LXC, pousse et exécute l'install
└── install/entrepot-install.sh  # tourne DANS le conteneur (Debian 12)
```

## Usage

```bash
# Sur l'hôte PVE (en root) :
bash scripts/proxmox/ct/entrepot.sh
# ou avec des paramètres explicites :
CT_ID=130 IP_CIDR=192.168.1.50/24 GW=192.168.1.1 BRANCH=master bash scripts/proxmox/ct/entrepot.sh
```

Le script demande interactivement : ID du CT, hostname, IP (ou `dhcp`), branche git.
Puis il :

1. télécharge le template Debian 12 (`pveam`),
2. crée un LXC **unprivileged** (rootfs 8 Go, 2 cores, 2 Go RAM — surchargeable via env),
3. pousse `install/entrepot-install.sh` dans le CT et l'exécute.

## Ce que fait l'installation (dans le LXC)

- PostgreSQL + user/db `entrepot` (mot de passe aléatoire),
- Node.js 20 (NodeSource), nginx, ufw (22/80/443),
- clone du dépôt (`REPO`/`BRANCH`), `npm ci`, `prisma migrate deploy`, build backend + frontend,
- secrets générés en local (`openssl rand`) dans `backend/.env` (chmod 600) : `SESSION_SECRET`, `ADMIN_PASSWORD`, `STORAGE_MASTER_KEY`, `DB_PASSWORD`,
- service systemd `entrepot-backend` (restart auto), nginx en reverse proxy (`/api/`, `/uploads/` → 127.0.0.1:3001, SPA sinon),
- backups quotidiens gérés par le backend lui-même (`BACKUP_DIR`, pg_dump à 3h).

## Après le déploiement

- URL : `http://<IP-du-CT>`
- Login : `admin@entrepot.local` + mot de passe affiché à la fin du script (généré aléatoirement — change-le à la première connexion).
- HTTPS : mets un reverse proxy (ou le overlay `docker/docker-compose.prod.yml` côté Traefik) devant, puis `HTTPS=true` + `CORS_ORIGIN` dans `backend/.env`.

## Mise à jour

```bash
pct exec <CT_ID> -- bash -c 'cd /opt/entrepot && sudo -u entrepot git fetch origin && sudo -u entrepot git checkout <tag> && cd backend && sudo -u entrepot npm ci && sudo -u entrepot npx prisma migrate deploy && sudo -u entrepot npm run build && systemctl restart entrepot-backend && cd ../frontend && sudo -u entrepot npm ci && sudo -u entrepot npm run build && systemctl reload nginx'
```

Ou via l'interface : settings/about → bouton « mettre à jour » (prépare backup + tag + commandes).
