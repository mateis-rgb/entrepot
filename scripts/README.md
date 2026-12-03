# L'Entrepôt — Scripts

Scripts d'administration/déploiement.

## Contenu

| Script | Description |
|---|---|
| `setup-https.sh` | génère des certificats TLS locaux avec **mkcert** pour servir l'app en HTTPS en dev |
| `proxmox/ct/entrepot.sh` | déploie L'Entrepôt dans un **LXC Proxmox** (style community-scripts) — à exécuter en root sur l'hôte PVE, voir `proxmox/README.md` |

Voir `docs/README.md` pour le détail d'utilisation.
