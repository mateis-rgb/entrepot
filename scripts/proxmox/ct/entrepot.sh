#!/usr/bin/env bash
# L'Entrepôt — création d'un LXC Proxmox (style community-scripts), v2 robuste
# À exécuter en root SUR l'hôte Proxmox VE.
# Power of 10 (shell) : set -euo pipefail, fonctions < 60 lignes, retours vérifiés, boucles bornées
set -euo pipefail

# --- Configuration (surchargeable par variables d'env) ---
CT_ID="${CT_ID:-130}"
HOSTNAME_LXC="${HOSTNAME_LXC:-entrepot}"
STORAGE="${STORAGE:-local-lvm}"
DISK_GO="${DISK_GO:-12}"
CORES="${CORES:-2}"
RAM_MB="${RAM_MB:-4096}" # le build Vite/tsc est gourmand
BRIDGE="${BRIDGE:-vmbr0}"
IP_CIDR="${IP_CIDR:-dhcp}"          # ex: 192.168.1.50/24
GW="${GW:-}"                         # ex: 192.168.1.1 (vide si dhcp)
REPO="${REPO:-https://github.com/mateis-rgb/entrepot.git}"
BRANCH="${BRANCH:-master}"
OS_TEMPLATE="${OS_TEMPLATE:-auto}"   # auto = debian-13 préféré, fallback debian-12
RAW_BASE="${RAW_BASE:-https://raw.githubusercontent.com/mateis-rgb/entrepot/master/scripts/proxmox}"

HDR() { printf '\033[1;36m== %s\033[0m\n' "$*"; }
OK() { printf '\033[32m[OK]\033[0m %s\n' "$*"; }
D() { printf '\033[34m>>\033[0m %s\n' "$*"; }
DIE() { printf '\033[31m[ERR]\033[0m %s\n' "$*" >&2; exit 1; }
ASK() { # ASK var défaut message — non interactif (curl|bash sans TTY) = défaut
    local var="$1" default="$2" msg="$3" val=""
    if [ -t 0 ]; then read -r -p "$msg [$default]: " val || val=""; fi
    val="${val:-$default}"
    printf -v "$var" '%s' "$val"
}

check_host() {
    [ "$(id -u)" -eq 0 ] || DIE "En root sur l'hôte Proxmox VE requis (pas dans un CT)"
    command -v pct >/dev/null 2>&1 || DIE "pct introuvable : es-tu bien sur l'hôte PVE ?"
    command -v pveam >/dev/null 2>&1 || DIE "pveam introuvable : hôte PVE requis"
    pveam update >/dev/null 2>&1 || D "pveam update a échoué (offline ?) — on continue avec le cache local"
    OK "Hôte Proxmox VE détecté"
}

choose_template() { # auto: debian-13 (trixie) préféré, fallback debian-12, sinon dernier debian-1x dispo
    local avail t
    avail="$(pveam available --section system 2>/dev/null | awk 'NR>1 {print $2}')"
    [ -n "$avail" ] || DIE "Aucun template system trouvé (pveam available)"
    if [ "$OS_TEMPLATE" != "auto" ]; then
        t="$(printf '%s\n' "$avail" | grep "^${OS_TEMPLATE}" | tail -1)"
    else
        t="$(printf '%s\n' "$avail" | grep '^debian-13-standard' | tail -1)"
        [ -n "$t" ] || t="$(printf '%s\n' "$avail" | grep '^debian-12-standard' | tail -1)"
        [ -n "$t" ] || t="$(printf '%s\n' "$avail" | grep -E '^debian-1[0-9]-standard' | tail -1)"
    fi
    [ -n "$t" ] || DIE "Template Debian introuvable. Disponibles: $(printf '%s' "$avail" | tr '\n' ' ')"
    pveam download local "$t" >/dev/null 2>&1 || DIE "Téléchargement du template $t a échoué (storage 'local' plein ?)"
    printf 'local:vztmpl/%s' "$t"
}

ct_exists() {
    pct list 2>/dev/null | awk -v id="$CT_ID" 'NR>1 && $1==id {found=1} END {exit !found}'
}

wait_boot() { # boucle bornée : 90 tentatives de 2s
    local i
    for i in $(seq 1 90); do
        if pct exec "$CT_ID" -- true 2>/dev/null; then return 0; fi
        sleep 2
    done
    return 1
}

create_container() {
    local tpl net_conf
    ct_exists && DIE "Le CT $CT_ID existe déjà (pct destroy $CT_ID --purge d'abord)"
    tpl="$(choose_template)"
    HDR "Création du LXC $CT_ID ($HOSTNAME_LXC, template $tpl)"
    net_conf="name=eth0,bridge=${BRIDGE},ip=${IP_CIDR}"
    [ -n "$GW" ] && net_conf="${net_conf},gw=${GW}"
    pct create "$CT_ID" "$tpl" \
        --hostname "$HOSTNAME_LXC" \
        --storage "$STORAGE" --rootfs "${STORAGE}:${DISK_GO}" \
        --cores "$CORES" --memory "$RAM_MB" --swap 0 \
        --net0 "$net_conf" \
        --unprivileged 1 --features keyctl=1 \
        --onboot 1 || DIE "pct create a échoué (storage $STORAGE plein ?)"
    pct start "$CT_ID" || DIE "pct start a échoué"
    wait_boot || DIE "Le CT $CT_ID ne répond pas à pct exec après 180s"
    OK "LXC $CT_ID créé et démarré"
}

fetch_install_script() { # local si clone du repo, sinon raw GitHub (curl | bash)
    local script_dir local_install dest
    script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd)" || script_dir=""
    local_install="${script_dir}/../install/entrepot-install.sh"
    if [ -n "$script_dir" ] && [ -f "$local_install" ]; then
        printf '%s' "$local_install"
        return 0
    fi
    dest="/tmp/entrepot-install.sh"
    D "Téléchargement de l'install depuis $RAW_BASE"
    curl -fsSL "${RAW_BASE}/install/entrepot-install.sh" -o "$dest" || DIE "curl raw.githubusercontent a échoué"
    printf '%s' "$dest"
}

run_install() {
    local install_script
    install_script="$(fetch_install_script)"
    HDR "Installation de L'Entrepôt dans le CT $CT_ID (cela prend quelques minutes)"
    pct push "$CT_ID" "$install_script" /tmp/entrepot-install.sh || DIE "pct push a échoué"
    pct exec "$CT_ID" -- env REPO="$REPO" BRANCH="$BRANCH" bash /tmp/entrepot-install.sh \
        || DIE "Installation échouée — relancer à la main: pct exec $CT_ID -- bash /tmp/entrepot-install.sh"
    OK "Installation terminée"
}

container_ip() {
    pct exec "$CT_ID" -- ip -4 addr show eth0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -1
}

print_summary() {
    local ip
    ip="$(container_ip)"
    HDR "Récapitulatif"
    printf 'CT ID    : %s\n' "$CT_ID"
    printf 'URL      : http://%s\n' "${ip:-<dhcp>}"
    printf 'Login    : admin@entrepot.local\n'
    printf 'Mot de passe admin (généré, à changer à la 1re connexion) :\n'
    pct exec "$CT_ID" -- cat /tmp/.entrepot_admin_pass 2>/dev/null \
        || pct exec "$CT_ID" -- journalctl -u entrepot-backend --no-pager -n 200 2>/dev/null | grep -o 'connexion): .*' \
        || printf '(déjà défini dans %s/backend/.env)\n' "$APP_DIR_DEFAULT:-/opt/entrepot}"
    printf '\n'
}

main() {
    HDR "L'Entrepôt — déploiement LXC Proxmox (v2)"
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
