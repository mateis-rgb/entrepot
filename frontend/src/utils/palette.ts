// Palettes de l'app : couleurs officielles, presets proposés (style néo-brutaliste), palettes custom (localStorage)
import { textOnColor } from "./color";

export const APP_PALETTE_COLORS = ["#ffd600", "#ff6b9d", "#4d9fff", "#3ddc68", "#b967ff", "#ff8c1a"];

// Présélections proposées dans settings/apparence : les 24 patches du ColorChecker Classic (X-Rite)
export const PRESET_COLORS = [
    "#735244", "#c29682", "#627a9f", "#576c43", "#8580b1", "#67bdaa", // peau sombre/claire, ciel, feuillage, fleur bleue, vert bleuté
    "#d67e2c", "#505ba6", "#c15a63", "#5e3c6c", "#9dbc40", "#e0a32e", // orange, bleu violacé, rouge modéré, violet, vert jaune, jaune orangé
    "#383d96", "#469449", "#af363c", "#e7c71f", "#bb5695", "#0885a1", // bleu, vert, rouge, jaune, magenta, cyan
    "#f3f3f2", "#a7a7a5", "#808080", "#545454", "#333333", "#1e1e1e", // blanc, neutres 8/6.5/5/3.5, noir
];

export function randomPaletteColor(): string {
    return APP_PALETTE_COLORS[Math.floor(Math.random() * APP_PALETTE_COLORS.length)] as string;
}

export interface CustomPalette { id: string; label: string; color: string; }
const CUSTOM_KEY = "entrepot_custom_palettes";

export function getCustomPalettes(): CustomPalette[] {
    try {
        const v: unknown = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? "[]");
        return Array.isArray(v) ? (v as CustomPalette[]) : [];
    } catch {
        return [];
    }
}

export function addCustomPalette(label: string, color: string): CustomPalette {
    const p: CustomPalette = { id: "custom-" + Date.now().toString(36), label, color };
    localStorage.setItem(CUSTOM_KEY, JSON.stringify([...getCustomPalettes(), p]));
    return p;
}

// Couleur d'une palette custom (null si palette standard)
export function customPaletteColor(palette: string): string | null {
    if (!palette.startsWith("custom-")) return null;
    return getCustomPalettes().find((p) => p.id === palette)?.color ?? null;
}

export function accentInkFor(color: string): string {
    return textOnColor(color);
}
