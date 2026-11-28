// Palettes de l'app : couleurs officielles, presets proposés (style néo-brutaliste), palettes custom (localStorage)
import { textOnColor } from "./color";

export const APP_PALETTE_COLORS = ["#ffd600", "#ff6b9d", "#4d9fff", "#3ddc68", "#b967ff", "#ff8c1a"];

// Présélections proposées dans settings/apparence : les 24 patches du ColorChecker Classic (X-Rite)
// Présélections : ColorChecker Classic rendu plus pastel/vif (même esprit que les palettes de l'app)
export const PRESET_COLORS = [
    "#c48063", "#e0a78d", "#678bc3", "#8ebf60", "#918ad0", "#6edec6", // peau sombre/claire, ciel, feuillage, fleur bleue, vert bleuté
    "#ff922c", "#8793df", "#e4606b", "#a454c5", "#d2ed7f", "#ffbb38", // orange, bleu violacé, rouge modéré, violet, vert jaune, jaune orangé
    "#5b62e3", "#70da75", "#ef666d", "#ffde30", "#df5bad", "#1ad5ff", // bleu, vert, rouge, jaune, magenta, cyan
    "#f3f3f2", "#a7a7a5", "#808080", "#545454", "#333333", "#1e1e1e", // blanc + neutres + noir (inchangés)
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
