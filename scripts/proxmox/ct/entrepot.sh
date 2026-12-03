#!/usr/bin/env bash
# L'Entrepôt — création d'un LXC Proxmox (style community-scripts)
# À exécuter en root SUR l'hôte Proxmox VE :  bash entrepot.sh
# Power of 10 (shell) : set -euo pipefail, fonctions < 60 lignes, retours vérifiés, boucles bornées
set -euo pipefail

# --- Configuration (surchargeable par variables d'env) ---
CT_ID="${CT_ID:-130}"
HOSTNAME_LXC="${HOSTNAME_LXC:-entrepot}"
STORAGE="${STORAGE:-local-lvm}"
DISK_GO="${DISK_GO:-8}"
CORES="${CORES:-2}"
RAM_MB="${RAM_MB:-2048}"
BRIDGE="${BRIDGE:-vmbr0}"
IP_CIDR="${IP_CIDR:-dhcp}"          # ex: 192.168.1.50/24
GW="${GW:-}"                         # ex: 192.168.1.1 (vide si dhcp)
REPO="${REPO:-https://github.com/mateis-rgb/entrepot.git}"
BRANCH="${BRANCH:-master}"
OS_TEMPLATE="${OS_TEMPLATE:-debian-12-standard}"
# Base raw GitHub : permet de télécharger l'install script si le ct script est lancé via curl | bash
RAW_BASE="${RAW_BASE:-https://raw.githubusercontent.com/mateis-rgb/entrepot/master/scripts/proxmox}"

HDR() { printf '\033[1;36m== %s\033[0m\n' "$*"; }
OK() { printf '\033[32m[OK]\033[0m %s\n' "$*"; }
D() { printf '\033[34m>>\033[0m %s\n' "$*"; }
DIE() { printf '\033[31m[ERR]\033[0m %s\n' "$*" >&2; exit 1; }
ASK() { # ASK var défaut message
    local var="$1" default="$2" msg="$3" val
    read -r -p "$msg [$default]: " val || true
    val="${val:-$default}"
    printf -v "$var" '%s' "$val"
}

check_host() {
    [ "$(id -u)" -eq 0 ] || DIE "Ce script doit tourner en root sur l'hôte Proxmox VE"
    command -v pct >/dev/null 2>&1 || DIE "pct introuvable : es-tu bien sur l'hôte PVE ?"
    pveam update >/dev/null 2>&1 || D "pveam update a échoué (pas grave si offline)"
    OK "Hôte Proxmox détecté"
}

resolve_template() {
    local tpl
    tpl="$(pveam available --section system 2>/dev/null | grep "${OS_TEMPLATE}" | awk '{print $2}' | tail -1)"
    [ -n "$tpl" ] || DIE "Template $OS_TEMPLATE introuvable (pveam available)"
    pveam download "local" "$tpl" >/dev/null 2>&1 || DIE "Téléchargement du template $tpl a échoué"
    printf '%s' "local:vztmpl/$tpl"
}

wait_boot() { # boucle bornée : max 90 tentatives de 2s
    local i
    for i in $(seq 1 90); do
        if pct exec "$CT_ID" -- true 2>/dev/null; then return 0; fi
        sleep 2
    done
    return 1
}

create_container() {
    local tpl net_conf
    [ -z "$(pct list | awk -v id="$CT_ID" '$1==id {print $1}')" ] || DIE "Le CT $CT_ID existe déjà"
    tpl="$(resolve_template)"
    HDR "Création du LXC $CT_ID ($HOSTNAME_LXC)"
    net_conf="name=eth0,bridge=${BRIDGE},ip=${IP_CIDR}"
    [ -n "$GW" ] && net_conf="${net_conf},gw=${GW}"
    pct create "$CT_ID" "$tpl" \
        --hostname "$HOSTNAME_LXC" \
        --storage "$STORAGE" --rootfs "${STORAGE}:${DISK_GO}" \
        --cores "$CORES" --memory "$RAM_MB" \
        --net0 "$net_conf" \
        --unprivileged 1 --features keyctl=1 \
        --onboot 1 --start 1 || DIE "pct create a échoué"
    wait_boot || DIE "Le CT $CT_ID n'a pas démarré en 180s"
    OK "LXC $CT_ID créé et démarré"
}

fetch_install_script() { # local si dispo (clone du repo), sinon raw GitHub (curl | bash)
    local script_dir local_install
    script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd)" || script_dir=""
    local_install="$script_dir/../install/entrepot-install.sh"
    if [ -n "$script_dir" ] && [ -f "$local_install" ]; then
        printf '%s' "$local_install"
        return 0
    fi
    local dest="/tmp/entrepot-install.sh"
    D "Téléchargement de l'install script depuis $RAW_BASE"
    curl -fsSL "$RAW_BASE/install/entrepot-install.sh" -o "$dest" || DIE "curl raw.githubusercontent a échoué"
    printf '%s' "$dest"
}

run_install() {
    local install_script
    install_script="$(fetch_install_script)"
    HDR "Installation de L'Entrepôt dans le CT $CT_ID"
    pct push "$CT_ID" "$install_script" /tmp/entrepot-install.sh || DIE "pct push a échoué"
    pct exec "$CT_ID" -- env REPO="$REPO" BRANCH="$BRANCH" bash /tmp/entrepot-install.sh \
        || DIE "L'installation dans le CT a échoué (voir logs ci-dessus)"
    OK "Installation terminée"
}

container_ip() {
    pct exec "$CT_ID" -- ip -4 addr show eth0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -1
}

print_summary() {
    local ip
    ip="$(container_ip)"
    HDR "Récapitulatif"
    printf 'CT ID      : %s\n' "$CT_ID"
    printf 'URL        : http://%s\n' "${ip:-dhcp}"
    printf 'Login      : admin@entrepot.local\n'
    printf 'Mot de passe admin (généré, change-le à la 1re connexion) :\n'
    pct exec "$CT_ID" -- cat /tmp/.entrepot_admin_pass 2>/dev/null || \
        pct exec "$CT_ID" -- journalctl -u entrepot-backend --no-pager -n 100 2>/dev/null | grep -o 'connexion): .*' || true
    printf '\n'
}

main() {
    HDR "L'Entrepôt — déploiement LXC Proxmox"
    ASK CT_ID "$CT_ID" "ID du conteneur"
    ASK HOSTNAME_LXC "$HOSTNAME_LXC" "Hostname du conteneur"
    ASK IP_CIDR "$IP_CIDR" "IP du conteneur (dhcp ou CIDR ex 192.168.1.50/24)"
    if [ "$IP_CIDR" != "dhcp" ]; then ASK GW "$GW" "Passerelle"; fi
    ASK BRANCH "$BRANCH" "Branche git à déployer"
    check_host
    create_container
    run_install
    print_summary
}

main "$@"
