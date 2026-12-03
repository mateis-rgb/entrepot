# Déploiement dans un LXC Proxmox — un seul script d'installation

Dépôt : **https://github.com/mateis-rgb/entrepot**

Un seul script : `install/entrepot-install.sh`, à exécuter **en root dans le LXC**.

| Script | Rôle | URL copiable |
|---|---|---|
| `install/entrepot-install.sh` | tout installer dans le LXC (Debian 12 ou 13) | https://github.com/mateis-rgb/entrepot/blob/master/scripts/proxmox/install/entrepot-install.sh |

## 1. Créer le LXC (manuel, via l'interface Proxmox ou en CLI)

Via l'interface PVE : **Datacenter → Créer CT** — template **Debian 13 (trixie)** (ou 12), unprivileged, disque ≥ 12 Go, RAM ≥ 4 Go (le build Vite/tsc est gourmand), 2 cores, réseau DHCP ou IP fixe.

Ou en CLI sur l'hôte PVE (exemple, à adapter) :

```bash
pveam update
pveam download local debian-13-standard_13.0-1_amd64.tar.zst   # nom exact: pveam available | grep debian-13
pct create 130 local:vztmpl/debian-13-standard_13.0-1_amd64.tar.zst \
  --hostname entrepot --storage local-lvm --rootfs local-lvm:12 \
  --cores 2 --memory 4096 --swap 0 --net0 name=eth0,bridge=vmbr0,ip=dhcp \
  --unprivileged 1 --features keyctl=1 --onboot 1
pct start 130
```

## 2. Lancer l'installation dans le LXC (en root)

One-liner depuis l'hôte PVE (télécharge et exécute le script) :

```bash
pct exec 130 -- bash -c "curl -fsSL https://raw.githubusercontent.com/mateis-rgb/entrepot/master/scripts/proxmox/install/entrepot-install.sh | bash"
```

Ou depuis la console du CT (PVE → CT → Console) :

```bash
curl -fsSL https://raw.githubusercontent.com/mateis-rgb/entrepot/master/scripts/proxmox/install/entrepot-install.sh | bash
```

> ⚠️ Si `/opt/entrepot` existe déjà et n'est pas vide (home créé par une ancienne tentative), vide-le d'abord : `rm -rf /opt/entrepot` puis relance. Le script est idempotent **à partir du premier clone réussi**.

Avec des paramètres (branche, version de Node, régénération des secrets) :

```bash
pct exec 130 -- env BRANCH=master NODE_VERSION=v22.14.0 bash -c "curl -fsSL https://raw.githubusercontent.com/mateis-rgb/entrepot/master/scripts/proxmox/install/entrepot-install.sh | bash"
```

| Variable d'env | Défaut | Rôle |
|---|---|---|
| `REPO` | `https://github.com/mateis-rgb/entrepot.git` | dépôt à cloner |
| `BRANCH` | `master` | branche/tag à déployer |
| `NODE_VERSION` | `v22.14.0` | version du tarball Node officiel |
| `FORCE_REGEN` | `0` | `1` = régénérer les secrets même si `.env` existe |

## Ce que fait le script (dans le LXC, pensé pour une Debian fraîche)

- paquets : PostgreSQL + client, nginx, git, curl, openssl, ufw, xz-utils — **pas de `sudo`** : détection root + `runuser` (refuse de tourner si ni root ni `entrepot`),
- **Node.js via tarball officiel** nodejs.org (pas NodeSource, dont le repo peut manquer sur trixie),
- PostgreSQL démarré via `pg_ctlcluster` (marche même sans systemd comme PID 1),
- clone du dépôt (ou `git pull` si relancé), `npm ci`, `prisma migrate deploy`, build backend + frontend,
- secrets générés en local (`openssl rand`) dans `backend/.env` (chmod 600, chown entrepot) : `SESSION_SECRET`, `ADMIN_PASSWORD`, `STORAGE_MASTER_KEY`, `DB_PASSWORD` — **conservés si le .env existe déjà** (relancer ne casse pas sessions/chiffrement),
- service systemd `entrepot-backend` (restart auto), nginx en reverse proxy (`/api/`, `/uploads/` → 127.0.0.1:3001, SPA sinon),
- ufw (22/80/443) en best-effort, attente du `/health` (max 60s) avec hint `journalctl -u entrepot-backend` en cas d'échec.

## 3. Après l'installation

- URL : **`http://<IP-du-CT>`** (port 80 — l'installation de base est en **HTTP**, rien n'écoute sur le 443 : `https://` donnera `ERR_CONNECTION_REFUSED`)
- Diagnostic rapide dans le CT : `ss -tlnp | grep -E ':(80|3001)'` (nginx sur :80, backend sur :3001) et `curl -s http://127.0.0.1:3001/health`
- Login : `admin@entrepot.local` + mot de passe affiché à la fin (généré aléatoirement — change-le à la première connexion). On le retrouve aussi avec : `pct exec 130 -- cat /tmp/.entrepot_admin_pass`
- HTTPS : mets un reverse proxy avec certificat devant le LXC sur l'hôte PVE (Nginx Proxy Manager, ou Traefik voir https://github.com/mateis-rgb/entrepot/blob/master/docker/docs/DEPLOY-PROD.md), pointant vers `http://<ip-du-lxc>` — le LXC reste en HTTP interne. Si tu actives `HTTPS=true` dans `/opt/entrepot/backend/.env`, mets aussi `CORS_ORIGIN=https://ton-domaine` puis `systemctl restart entrepot-backend`.

## Mise à jour

```bash
pct exec 130 -- bash -c "curl -fsSL https://raw.githubusercontent.com/mateis-rgb/entrepot/master/scripts/proxmox/install/entrepot-install.sh | env BRANCH=v0.3.0 bash"
```

(le script est idempotent : pull + migrate + rebuild + restart, secrets conservés). Ou via l'app : settings/about → « mettre à jour » (backup + tag + commandes).
