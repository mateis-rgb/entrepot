// Palettes de l'app : couleurs officielles, presets proposés (style néo-brutaliste), palettes custom (localStorage)
import { textOnColor } from "./color";

export const APP_PALETTE_COLORS = ["#ffd600", "#ff6b9d", "#4d9fff", "#3ddc68", "#b967ff", "#ff8c1a"];

// Présélections proposées dans settings/apparence : vives, saturées, flat (même famille que les palettes)
export const PRESET_COLORS = [
    "#ffd600", "#ff6b9d", "#4d9fff", "#3ddc68", "#b967ff", "#ff8c1a",
    "#ff4d4d", "#00c2a8", "#ff9f1c", "#2ec4b6", "#e71d36", "#011627",
    "#8ac926", "#6a4c93", "#1982c4", "#ffca3a", "#ff595e", "#35d0ba",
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
