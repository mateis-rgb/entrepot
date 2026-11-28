import { useState } from "react";
import { FiPlus, FiTrash2 } from "react-icons/fi";
// Modale d'édition d'une liste modifiable : option colorisable dans le titre, éléments, couleurs (Power of 10 R4)
import { useTranslation } from "../../i18n/I18nContext";
import { api } from "../../services/api";
import { refreshConfigLists } from "../../hooks/useConfigLists";
import Modal from "../ui/Modal";
import BrutalCheckbox from "../ui/BrutalCheckbox";
import { randomPaletteColor } from "../../utils/palette";

interface Item { name: string; color: string; }

interface Props {
    listKey: string;
    label: string;
    values: string[];
    colorizable: boolean;
    colors: Record<string, string>;
    onClose: () => void;
    onSaved: () => void;
}

function ItemRow({ item, showColor, onChange, onRemove }: {
    item: Item; showColor: boolean; onChange: (patch: Partial<Item>) => void; onRemove: () => void;
}): JSX.Element {
    const { t } = useTranslation();
    return (
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            {showColor && (
                <input type="color" value={item.color} title={t("settings.lists.itemColor")}
                    onChange={(e) => onChange({ color: e.target.value })}
                    style={{ width: "36px", height: "36px", padding: "2px", border: "2px solid var(--ink)", background: "var(--surface)", cursor: "pointer", flexShrink: 0 }} />
            )}
            <input className="input" value={item.name} placeholder={t("settings.lists.itemName")} autoFocus={item.name === ""}
                onChange={(e) => onChange({ name: e.target.value })} style={{ flex: 1 }} />
            <button type="button" className="btn-ghost" onClick={onRemove} title={t("common.delete")} aria-label={t("common.delete")} style={{ flexShrink: 0 }}>
                <FiTrash2 />
            </button>
        </div>
    );
}

export default function ListEditorModal({ listKey, label, values, colorizable, colors, onClose, onSaved }: Props): JSX.Element {
    const { t } = useTranslation();
    const [items, setItems] = useState<Item[]>(() => values.map((v) => ({ name: v, color: colors[v] ?? randomPaletteColor() })));
    const [colorizableOn, setColorizableOn] = useState(colorizable);

    // Coche colorisable : couleur random (palette de l'app) pour les éléments qui n'en ont pas
    const toggleColorizable = (on: boolean): void => {
        setColorizableOn(on);
        if (on) setItems((arr) => arr.map((it) => (colors[it.name] !== undefined ? it : { ...it, color: randomPaletteColor() })));
    };

    const setItem = (i: number, patch: Partial<Item>): void => {
        setItems((arr) => arr.map((it, j) => (j === i ? { ...it, ...patch } : it)));
    };

    const save = async (): Promise<void> => {
        const names = items.map((i) => i.name.trim()).filter((n) => n.length > 0);
        const colorRec: Record<string, string> = {};
        for (const i of items) {
            if (colorizableOn && i.name.trim().length > 0) colorRec[i.name.trim()] = i.color;
        }
        await api.put(`/api/config/${listKey}`, { values: names });
        await api.put(`/api/config/${listKey}__colorizable`, { values: [colorizableOn ? "1" : ""] });
        await api.put(`/api/config/${listKey}__colors`, { values: [JSON.stringify(colorRec)] });
        refreshConfigLists();
        onSaved();
    };

    const title = (
        <span style={{ display: "flex", alignItems: "center", gap: "0.9rem", flexWrap: "wrap" }}>
            {label}
            <BrutalCheckbox checked={colorizableOn} onChange={toggleColorizable} label={t("settings.lists.colorizable")} />
        </span>
    );

    return (
        <Modal title={title} onClose={onClose} maxWidth="560px">
            <div>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", maxHeight: "40vh", overflowY: "auto", paddingRight: "4px" }}>
                    {items.map((it, i) => (
                        <ItemRow key={i} item={it} showColor={colorizableOn}
                            onChange={(patch) => setItem(i, patch)}
                            onRemove={() => setItems((arr) => arr.filter((_, j) => j !== i))} />
                    ))}
                    {items.length === 0 && <p style={{ color: "var(--muted)", margin: 0 }}>{t("settings.lists.emptyList")}</p>}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginTop: "1.25rem" }}>
                    <button type="button" className="btn-secondary"
                        onClick={() => setItems((a) => [...a, { name: "", color: randomPaletteColor() }])}>
                        <span className="ic"><FiPlus /> {t("settings.lists.addItem")}</span>
                    </button>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                        <button type="button" className="btn-ghost" onClick={onClose}>{t("common.cancel")}</button>
                        <button type="button" className="btn" onClick={() => void save()}>{t("common.save")}</button>
                    </div>
                </div>
            </div>
        </Modal>
    );
}
