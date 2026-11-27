// Contraste du texte sur une couleur de fond hex (pour badges/carrés colorés)
export function textOnColor(bg: string): string {
    const m = /^#([0-9a-f]{6})$/i.exec(bg);
    if (!m || m[1] === undefined) return "#000";
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? "#000" : "#fff";
}
