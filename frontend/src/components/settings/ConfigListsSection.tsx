import { FiEdit3 } from "react-icons/fi";
// Section listes modifiables : badges (colorés si couleur attribuée) + ouverture du modal d'édition (Power of 10 R4)
import { useTranslation } from "../../i18n/I18nContext";
import { useModules } from "../../context/ModulesContext";
import { textOnColor } from "../../utils/color";

export const CONFIG_KEYS: Record<string, string> = {
    project_statuses: "settings.lists.projectStatuses",
    project_types: "settings.lists.projectTypes",
    stock_units: "settings.lists.units",
    stock_locations: "settings.lists.locations",
    stock_categories: "settings.lists.stockCategories",
};

export function parseColors(raw: string | undefined): Record<string, string> {
    if (!raw) return {};
    try {
        const v: unknown = JSON.parse(raw);
        return typeof v === "object" && v !== null ? (v as Record<string, string>) : {};
    } catch {
        return {};
    }
}

interface Props {
    configs: Record<string, string[]>;
    onEditList: (key: string) => void;
}

export default function ConfigListsSection({ configs, onEditList }: Props): JSX.Element {
    const { t } = useTranslation();
    const { enabled } = useModules();
    const entries = Object.entries(CONFIG_KEYS).filter(([key]) => !key.startsWith("stock_") || enabled("stock"));
    return (
        <div className="card">
            <h2 style={{ fontSize: "1.125rem", fontWeight: 600, marginBottom: "1rem" }}><span className="ic"><FiEdit3 /> Listes modifiables</span></h2>
            {entries.map(([key, labelKey]) => {
                const colors = parseColors(configs[`${key}__colors`]?.[0]);
                return (
                    <div key={key} style={{ marginBottom: "1rem", paddingBottom: "1rem", borderBottom: "1px solid var(--surface-2)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <strong style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>{t(labelKey)}
                                {(configs[`${key}__colorizable`]?.[0] ?? "") === "1" && (
                                    <span className="badge" style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)", fontSize: "0.65rem" }}>
                                        {t("settings.lists.colorized")}
                                    </span>
                                )}
                            </strong>
                            <button className="btn-secondary" onClick={() => onEditList(key)}>
                                {t("common.edit")}
                            </button>
                        </div>
                        <div style={{ display: "flex", gap: "0.375rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
                            {(configs[key] ?? []).map((v) => {
                                const c = colors[v] ?? null;
                                return (
                                    <span key={v} className="badge"
                                        style={c !== null
                                            ? { backgroundColor: c, color: textOnColor(c) }
                                            : { backgroundColor: "var(--surface-2)", color: "var(--text)" }}>
                                        {v}
                                    </span>
                                );
                            })}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
