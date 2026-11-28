import { useState } from "react";
import { FiArrowRight, FiPlus } from "react-icons/fi";
// Onglet Apparence - palettes (+ custom via bouton "+") + thème clair/sombre/système (Power of 10 R4)
import { useTheme } from "../../context/AppContext";
import { useTranslation } from "../../i18n/I18nContext";
import Modal from "../ui/Modal";
import { PRESET_COLORS, getCustomPalettes, addCustomPalette } from "../../utils/palette";

const PALETTES = [
    { id: "yellow", label: "Jaune", color: "#ffd600" },
    { id: "pink", label: "Rose", color: "#ff6b9d" },
    { id: "blue", label: "Bleu", color: "#4d9fff" },
    { id: "green", label: "Vert", color: "#3ddc68" },
    { id: "violet", label: "Violet", color: "#b967ff" },
    { id: "orange", label: "Orange", color: "#ff8c1a" },
] as const;

const THEME_KEYS: Record<string, string> = {
    light: "appearance.themeLight",
    dark: "appearance.themeDark",
    system: "appearance.themeSystem",
};

function Swatch({ color, active, onClick, title }: { color: string; active: boolean; onClick: () => void; title: string }): JSX.Element {
    return (
        <button onClick={onClick} title={title}
            style={{
                width: "44px", height: "44px", background: color,
                border: "3px solid var(--ink)",
                boxShadow: active ? "4px 4px 0 var(--ink)" : "none",
                transform: active ? "translate(-2px,-2px)" : "none",
                cursor: "pointer",
            }} />
    );
}

function CustomPaletteModal({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }): JSX.Element {
    const { t } = useTranslation();
    const [color, setColor] = useState("#ff4d4d");
    const [name, setName] = useState("");
    const submit = (): void => {
        const p = addCustomPalette(name.trim() || color, color);
        onAdded(p.id);
    };
    return (
        <Modal title={t("appearance.customColorTitle")} onClose={onClose} maxWidth="480px">
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
                    <input type="color" value={color} onChange={(e) => setColor(e.target.value)}
                        style={{ width: "52px", height: "52px", padding: "2px", border: "3px solid var(--ink)", background: "var(--surface)", cursor: "pointer", flexShrink: 0 }} />
                    <input className="input" value={name} onChange={(e) => setName(e.target.value)}
                        placeholder={t("appearance.colorName")} style={{ flex: 1 }} />
                </div>
                <div>
                    <p className="label" style={{ marginBottom: "0.5rem" }}>{t("appearance.presets")}</p>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: "0.5rem" }}>
                        {PRESET_COLORS.map((c) => (
                            <button key={c} onClick={() => setColor(c)} title={c}
                                style={{
                                    height: "34px", background: c, cursor: "pointer",
                                    border: color === c ? "3px solid var(--ink)" : "2px solid var(--ink)",
                                    boxShadow: color === c ? "3px 3px 0 var(--ink)" : "none",
                                }} />
                        ))}
                    </div>
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                    <button type="button" className="btn-ghost" onClick={onClose}>{t("common.cancel")}</button>
                    <button type="button" className="btn" onClick={submit}>{t("common.save")}</button>
                </div>
            </div>
        </Modal>
    );
}

export default function AppearanceSection(): JSX.Element {
    const { palette, setPalette, theme, setTheme, resolvedTheme } = useTheme();
    const { t } = useTranslation();
    const [showCustom, setShowCustom] = useState(false);
    const [customs, setCustoms] = useState(() => getCustomPalettes());

    const allPalettes = [...PALETTES.map((p) => ({ id: p.id, label: p.label, color: p.color })), ...customs];

    return (
        <div className="card">
            <h2 style={{ fontSize: "1.1rem", fontWeight: 700, textTransform: "uppercase", marginTop: 0, marginBottom: "1rem" }}>
                {t("appearance.title")}
            </h2>

            <p className="label">{t("appearance.palette")}</p>
            <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", marginBottom: "1.5rem", alignItems: "center" }}>
                {allPalettes.map((p) => (
                    <Swatch key={p.id} color={p.color} active={palette === p.id} title={p.label} onClick={() => setPalette(p.id)} />
                ))}
                <button onClick={() => setShowCustom(true)} title={t("appearance.addColor")} aria-label={t("appearance.addColor")}
                    style={{
                        width: "44px", height: "44px", border: "3px dashed var(--ink)", background: "var(--surface)",
                        display: "inline-flex", alignItems: "center", justifyContent: "center",
                        cursor: "pointer", color: "var(--text)", fontSize: "1.2rem",
                    }}>
                    <FiPlus />
                </button>
            </div>

            <p className="label">{t("appearance.theme")}</p>
            <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
                {(Object.keys(THEME_KEYS) as Array<keyof typeof THEME_KEYS>).map((id) => (
                    <button
                        key={id}
                        className={theme === id ? "btn" : "btn-ghost"}
                        onClick={() => setTheme(id as "dark" | "light" | "system")}
                    >
                        {t(THEME_KEYS[id] ?? "")}
                    </button>
                ))}
            </div>
            {theme === "system" && (
                <p className="mono" style={{ marginTop: "0.75rem", fontSize: "0.72rem", color: "var(--muted)" }}>
                    <span className="ic"><FiArrowRight /> {resolvedTheme === "dark" ? "sombre" : "clair"}</span>
                </p>
            )}
            {showCustom && (
                <CustomPaletteModal onClose={() => setShowCustom(false)}
                    onAdded={(id) => { setCustoms(getCustomPalettes()); setPalette(id); setShowCustom(false); }} />
            )}
        </div>
    );
}
