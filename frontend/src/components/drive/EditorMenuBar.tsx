// Barre de menus déroulants de l'éditeur (style éditeur de bureau : Fichier / Édition / Insérer selon le type) - Power of 10 R4
import { useEffect, useRef, useState } from "react";
import { FiChevronDown } from "react-icons/fi";
import { useTranslation } from "../../i18n/I18nContext";
import { EditorMode } from "../../utils/textFiles";
import { MD_TOOLS, SCRIPT_TOOLS, Tool } from "./EditorToolbar";

interface Props {
    mode: EditorMode;
    disabled: boolean;
    canUndo: boolean;
    canRedo: boolean;
    onInsert: (before: string, after: string, placeholder: string) => void;
    onTab: () => void;
    onUndo: () => void;
    onRedo: () => void;
    onSave: () => void;
    onClose: () => void;
}

interface MenuItem {
    labelKey: string;
    shortcut: string;
    action: () => void;
    disabled?: boolean;
    sepBefore?: boolean;
}

interface Menu {
    labelKey: string;
    items: MenuItem[];
}

const mod = (): string => (typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform)) ? "Cmd" : "Ctrl";

function MenuDropdown(props: { labelKey: string; items: MenuItem[]; disabled: boolean }): JSX.Element {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onDoc = (e: MouseEvent): void => {
            if (ref.current !== null && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener("mousedown", onDoc);
        return () => document.removeEventListener("mousedown", onDoc);
    }, [open]);

    return (
        <div ref={ref} style={{ position: "relative" }}>
            <button type="button" className={open ? "btn" : "btn-ghost"} disabled={props.disabled}
                style={{ padding: "0.3rem 0.6rem", fontSize: "0.8rem", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "0.3rem" }}
                onClick={() => setOpen(!open)}>
                {t(props.labelKey)} <FiChevronDown size={12} />
            </button>
            {open && (
                <div style={{
                    position: "absolute", top: "calc(100% + 4px)", left: 0, zIndex: 200,
                    minWidth: "210px", border: "2px solid var(--ink)", background: "var(--surface)",
                    boxShadow: "4px 4px 0 var(--ink)", padding: "2px 0",
                }}>
                    {props.items.map((it) => (
                        <div key={it.labelKey}>
                            {it.sepBefore === true && <div style={{ borderTop: "2px solid var(--ink)", margin: "3px 0" }} />}
                            <button type="button" className="menu-item" disabled={it.disabled === true}
                                onClick={() => { setOpen(false); it.action(); }}>
                                <span>{t(it.labelKey)}</span>
                                {it.shortcut !== "" && (
                                    <span className="mono" style={{ marginLeft: "auto", fontSize: "0.65rem", color: "var(--muted)" }}>{it.shortcut}</span>
                                )}
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function buildMenus(p: Props): Menu[] {
    const tools: Tool[] = p.mode === "script" ? SCRIPT_TOOLS : MD_TOOLS;
    return [
        {
            labelKey: "editor.menuFile",
            items: [
                { labelKey: "editor.menuSave", shortcut: `${mod()}+S`, action: p.onSave, disabled: p.disabled },
                { labelKey: "editor.menuClose", shortcut: "Esc", action: p.onClose, sepBefore: true },
            ],
        },
        {
            labelKey: "editor.menuEdit",
            items: [
                { labelKey: "editor.nUndo", shortcut: `${mod()}+Z`, action: p.onUndo, disabled: p.disabled || !p.canUndo },
                { labelKey: "editor.nRedo", shortcut: `${mod()}+Shift+Z`, action: p.onRedo, disabled: p.disabled || !p.canRedo },
                { labelKey: "editor.nTab", shortcut: "Tab", action: p.onTab, sepBefore: true, disabled: p.disabled },
            ],
        },
        {
            labelKey: "editor.menuInsert",
            items: tools.map((tool): MenuItem => ({
                labelKey: tool.nameKey,
                shortcut: tool.shortcut,
                action: () => p.onInsert(tool.before, tool.after, tool.ph),
                disabled: p.disabled,
            })),
        },
    ];
}

export default function EditorMenuBar(props: Props): JSX.Element {
    const menus = buildMenus(props);
    return (
        <div style={{
            display: "flex", gap: "0.25rem", alignItems: "center",
            padding: "0.3rem 0.5rem", borderBottom: "2px solid var(--ink)", background: "var(--surface-2)",
        }}>
            {menus.map((m) => <MenuDropdown key={m.labelKey} labelKey={m.labelKey} items={m.items} disabled={props.disabled} />)}
        </div>
    );
}
