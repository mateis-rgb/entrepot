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

Le script demande **interactivement tous les paramètres du LXC**, avec des défauts détectés sur l'hôte (en non interactif — `curl | bash` sans TTY — les défauts sont pris, et chaque paramètre reste surchargeable par variable d'env avant le lancement) :

| Paramètre | Défaut | Variable d'env |
|---|---|---|
| ID du CT | `130` | `CT_ID` |
| Hostname | `entrepot` | `HOSTNAME_LXC` |
| Storage rootfs | `local-lvm` si dispo, sinon 1er storage rootdir détecté | `STORAGE` (choix validé contre `pvesm status`) |
| Disque | `12` Go (4–500) | `DISK_GO` |
| Cores | `2` (1–nproc) | `CORES` |
| RAM | `4096` Mo (1024–65536, le build Vite/tsc est gourmand) | `RAM_MB` |
| Bridge | `vmbr0` si présent, sinon 1er bridge détecté | `BRIDGE` (choix validé) |
| IP | `dhcp` ou CIDR + passerelle | `IP_CIDR`, `GW` |
| Template OS | `auto` = **Debian 13 (trixie) préféré, fallback 12** | `OS_TEMPLATE` |
| Branche git | `master` | `BRANCH` |

Puis il :

1. télécharge le template choisi (`pveam`),
2. crée un LXC **unprivileged**,
3. pousse l'install script dans le CT et l'exécute.

## Ce que fait l'installation (dans le LXC) — pensé pour une Debian fraîche

- paquets : PostgreSQL + client, nginx, git, curl, openssl, ufw, xz-utils (pas de `sudo` : le script détecte root et utilise `runuser`),
- **Node.js 22 via le tarball officiel** nodejs.org (pas NodeSource, dont le repo peut manquer sur trixie) — `NODE_VERSION` surchargeable,
- PostgreSQL démarré via `pg_ctlcluster` (fonctionne même sans systemd comme PID 1),
- clone du dépôt (`REPO`/`BRANCH`) ou `git pull` si relancé, `npm ci`, `prisma migrate deploy`, build backend + frontend,
- secrets générés en local (`openssl rand`) dans `backend/.env` (chmod 600, chown entrepot) : `SESSION_SECRET`, `ADMIN_PASSWORD`, `STORAGE_MASTER_KEY`, `DB_PASSWORD` — **conservés si le .env existe déjà** (relancer le script ne casse pas les sessions/chiffrement ; `FORCE_REGEN=1` pour forcer),
- service systemd `entrepot-backend` (restart auto) : https://github.com/mateis-rgb/entrepot/blob/master/scripts/proxmox/install/entrepot-install.sh
- nginx en reverse proxy (`/api/`, `/uploads/` → 127.0.0.1:3001, SPA sinon),
- ufw (22/80/443) en best-effort (peut échouer en conteneur non privilégié),
- backups quotidiens gérés par le backend lui-même (`BACKUP_DIR`, pg_dump à 3h),
- attente du `/health` (max 60s) avec message de debug `journalctl` en cas d'échec.

## Après le déploiement

- URL : `http://<IP-du-CT>`
- Login : `admin@entrepot.local` + mot de passe affiché à la fin du script (généré aléatoirement — change-le à la première connexion).
- HTTPS : mets un reverse proxy devant le LXC, ou inspire-toi de l'overlay Docker prod : https://github.com/mateis-rgb/entrepot/blob/master/docker/docker-compose.prod.yml (Traefik + Let's Encrypt, doc : https://github.com/mateis-rgb/entrepot/blob/master/docker/docs/DEPLOY-PROD.md), puis `HTTPS=true` + `CORS_ORIGIN` dans `backend/.env`.

## Mise à jour du LXC

```bash
pct exec <CT_ID> -- bash -c 'cd /opt/entrepot && sudo -u entrepot git fetch origin && sudo -u entrepot git checkout <tag> && cd backend && sudo -u entrepot npm ci && sudo -u entrepot npx prisma migrate deploy && sudo -u entrepot npm run build && systemctl restart entrepot-backend && cd ../frontend && sudo -u entrepot npm ci && sudo -u entrepot npm run build && systemctl reload nginx'
```

Ou via l'interface de l'app : settings/about → bouton « mettre à jour » (prépare backup + tag + commandes) — voir https://github.com/mateis-rgb/entrepot/tree/master/frontend/src/components/settings (UpdateSection).
