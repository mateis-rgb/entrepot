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

ASK_CHOICE() { # ASK_CHOICE var défaut "choix1 choix2 ..." message — valide contre la liste, max 5 essais
    local var="$1" default="$2" choices="$3" msg="$4" i
    for i in 1 2 3 4 5; do
        ASK "$var" "$default" "$msg [$choices]"
        case " $choices " in *" ${!var} "*) return 0 ;; esac
        D "Valeur invalide (attendu un de: $choices)"
    done
    DIE "Trop de tentatives pour: $msg"
}

ASK_NUM() { # ASK_NUM var défaut min max message — entier dans [min,max], max 5 essais
    local var="$1" default="$2" min="$3" max="$4" msg="$5" i val
    for i in 1 2 3 4 5; do
        ASK "$var" "$default" "$msg ($min-$max)"
        val="${!var}"
        if printf '%s' "$val" | grep -qE '^[0-9]+$' && [ "$val" -ge "$min" ] && [ "$val" -le "$max" ]; then return 0; fi
        D "Valeur invalide (entier entre $min et $max)"
    done
    DIE "Trop de tentatives pour: $msg"
}

list_storages() { # storages capables d'héberger un rootfs de CT
    pvesm status -content rootdir,vztmpl 2>/dev/null | awk 'NR>1 {print $1}' | sort -u
}

default_storage() {
    local s
    s="$(list_storages | grep -x 'local-lvm' || true)"
    if [ -n "$s" ]; then printf 'local-lvm'; return; fi
    list_storages | head -1
}

list_bridges() {
    local b
    b="$(ip -o link show type bridge 2>/dev/null | awk -F': ' '{print $2}' | sort -u)"
    if [ -z "$b" ]; then
        b="$(grep -oE '^[a-z]+[0-9]+' /etc/network/interfaces 2>/dev/null | sort -u || true)"
    fi
    printf '%s' "$b"
}

default_bridge() {
    local b
    b="$(list_bridges | grep -x 'vmbr0' || true)"
    if [ -n "$b" ]; then printf 'vmbr0'; return; fi
    list_bridges | head -1
}

prompt_params() { # tous les paramètres du LXC, interactifs avec défauts détectés
    local storages bridges nproc
    storages="$(list_storages | tr '\n' ' ' | sed 's/ $//')"
    bridges="$(list_bridges | tr '\n' ' ' | sed 's/ $//')"
    nproc="$(nproc 2>/dev/null || echo 2)"
    [ "$nproc" -ge 2 ] || nproc=2
    ASK CT_ID "$CT_ID" "ID du conteneur (CT)"
    ASK HOSTNAME_LXC "$HOSTNAME_LXC" "Hostname du conteneur"
    if [ -n "$storages" ]; then
        ASK_CHOICE STORAGE "$(default_storage)" "$storages" "Storage pour le rootfs"
    else
        ASK STORAGE "$STORAGE" "Storage pour le rootfs"
    fi
    ASK_NUM DISK_GO "$DISK_GO" 4 500 "Taille du disque (Go)"
    ASK_NUM CORES "$CORES" 1 "$nproc" "Nombre de cores CPU"
    ASK_NUM RAM_MB "$RAM_MB" 1024 65536 "RAM (Mo)"
    if [ -n "$bridges" ]; then
        ASK_CHOICE BRIDGE "$(default_bridge)" "$bridges" "Bridge réseau"
    else
        ASK BRIDGE "$BRIDGE" "Bridge réseau"
    fi
    ASK IP_CIDR "$IP_CIDR" "IP du conteneur (dhcp ou CIDR ex 192.168.1.50/24)"
    if [ "$IP_CIDR" != "dhcp" ]; then ASK GW "$GW" "Passerelle"; fi
    ASK OS_TEMPLATE "$OS_TEMPLATE" "Template OS (auto = debian-13 puis 12, ou ex debian-12-standard)"
    ASK BRANCH "$BRANCH" "Branche git à déployer"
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
    check_host # avant les questions : permet de détecter storages/bridges
    prompt_params
    create_container
    run_install
    print_summary
}

main "$@"
