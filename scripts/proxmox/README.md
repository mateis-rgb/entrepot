# Déploiement Proxmox VE (LXC) — style community-scripts

Dépôt : **https://github.com/mateis-rgb/entrepot**

Deux scripts :

| Script | Rôle | URL copiable |
|---|---|---|
| `ct/entrepot.sh` | hôte PVE (root) : crée le LXC, pousse et exécute l'install | https://github.com/mateis-rgb/entrepot/blob/master/scripts/proxmox/ct/entrepot.sh |
| `install/entrepot-install.sh` | dans le CT (Debian 12) : installe tout | https://github.com/mateis-rgb/entrepot/blob/master/scripts/proxmox/install/entrepot-install.sh |

## Usage (copier-coller sur l'hôte Proxmox VE, en root)

En une ligne (le script télécharge lui-même l'install depuis GitHub) :

```bash
curl -fsSL https://raw.githubusercontent.com/mateis-rgb/entrepot/master/scripts/proxmox/ct/entrepot.sh | bash
```

Ou depuis un clone du dépôt :

```bash
git clone --depth 1 https://github.com/mateis-rgb/entrepot.git && bash entrepot/scripts/proxmox/ct/entrepot.sh
```

Avec des paramètres explicites :

```bash
curl -fsSL https://raw.githubusercontent.com/mateis-rgb/entrepot/master/scripts/proxmox/ct/entrepot.sh | env CT_ID=130 IP_CIDR=192.168.1.50/24 GW=192.168.1.1 BRANCH=master bash
```

Le script demande interactivement : ID du CT, hostname, IP (ou `dhcp`), branche git. Puis il :

1. télécharge le template Debian 12 (`pveam`),
2. crée un LXC **unprivileged** (rootfs 8 Go, 2 cores, 2 Go RAM — surchargeable via env `DISK_GO`, `CORES`, `RAM_MB`, `STORAGE`, `BRIDGE`),
3. pousse l'install script dans le CT et l'exécute.

## Ce que fait l'installation (dans le LXC)

- PostgreSQL + user/db `entrepot` (mot de passe aléatoire),
- Node.js 20 (NodeSource), nginx, ufw (22/80/443),
- clone du dépôt (`REPO`/`BRANCH`), `npm ci`, `prisma migrate deploy`, build backend + frontend,
- secrets générés en local (`openssl rand`) dans `backend/.env` (chmod 600) : `SESSION_SECRET`, `ADMIN_PASSWORD`, `STORAGE_MASTER_KEY`, `DB_PASSWORD`,
- service systemd `entrepot-backend` (restart auto) : https://github.com/mateis-rgb/entrepot/blob/master/scripts/proxmox/install/entrepot-install.sh
- nginx en reverse proxy (`/api/`, `/uploads/` → 127.0.0.1:3001, SPA sinon),
- backups quotidiens gérés par le backend lui-même (`BACKUP_DIR`, pg_dump à 3h).

## Après le déploiement

- URL : `http://<IP-du-CT>`
- Login : `admin@entrepot.local` + mot de passe affiché à la fin du script (généré aléatoirement — change-le à la première connexion).
- HTTPS : mets un reverse proxy devant le LXC, ou inspire-toi de l'overlay Docker prod : https://github.com/mateis-rgb/entrepot/blob/master/docker/docker-compose.prod.yml (Traefik + Let's Encrypt, doc : https://github.com/mateis-rgb/entrepot/blob/master/docker/docs/DEPLOY-PROD.md), puis `HTTPS=true` + `CORS_ORIGIN` dans `backend/.env`.

## Mise à jour du LXC

```bash
pct exec <CT_ID> -- bash -c 'cd /opt/entrepot && sudo -u entrepot git fetch origin && sudo -u entrepot git checkout <tag> && cd backend && sudo -u entrepot npm ci && sudo -u entrepot npx prisma migrate deploy && sudo -u entrepot npm run build && systemctl restart entrepot-backend && cd ../frontend && sudo -u entrepot npm ci && sudo -u entrepot npm run build && systemctl reload nginx'
```

Ou via l'interface de l'app : settings/about → bouton « mettre à jour » (prépare backup + tag + commandes) — voir https://github.com/mateis-rgb/entrepot/tree/master/frontend/src/components/settings (UpdateSection).
