// Tableau des projets (Power of 10 R4)
import { useTranslation } from "../../i18n/I18nContext";
import { useNavigate } from "react-router-dom";
import { Project } from "../../types";
import { ProgressBar } from "../ui/ProgressBar";
import ColorBadge from "../ui/ColorBadge";
import { useConfigLists, listColors } from "../../hooks/useConfigLists";
import { computeProgress } from "../../utils/progress";

const STATUS_COLORS: Record<string, string> = {
    "En étude": "var(--accent)",
    "En cours": "var(--green)",
    "Terminé": "var(--accent)",
    "Archivé": "var(--muted)",
    "Annulé": "var(--danger)",
};

interface Props {
    projects: Project[];
}

export default function ProjectTable({ projects }: Props): JSX.Element {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const statusColors = listColors(useConfigLists(), "project_statuses");
    return (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                    <tr>
                        <th className="table-header">{t("drive.name")}</th>
                        <th className="table-header">{t("project.client")}</th>
                        <th className="table-header">{t("project.status")}</th>
                        <th className="table-header">{t("project.type")}</th>
                        <th className="table-header">{t("common.progress")}</th>
                        <th className="table-header">Budget</th>
                    </tr>
                </thead>
                <tbody>
                    {projects.map((p) => (
                        <tr key={p.id} onClick={() => navigate("/projects/" + p.id)}
                            onKeyDown={(e) => { if (e.key === "Enter") navigate("/projects/" + p.id); }}
                            tabIndex={0} role="link" aria-label={p.name}
                            style={{ cursor: "pointer" }}>
                            <td className="table-cell" style={{ fontWeight: 600 }}>{p.name}</td>
                            <td className="table-cell">{p.client || "—"}</td>
                            <td className="table-cell">
                                <ColorBadge value={p.status} colors={statusColors} fallback={STATUS_COLORS[p.status] ?? "var(--surface-2)"} />
                            </td>
                            <td className="table-cell">{p.type || "—"}</td>
                            <td className="table-cell"><ProgressBar value={computeProgress(p.startDate, p.endDate, [])} width={80} /></td>
                            <td className="table-cell">{p.budget !== null ? `${p.budget} €` : "—"}</td>
                        </tr>
                    ))}
                    {projects.length === 0 && (
                        <tr><td className="table-cell" colSpan={6} style={{ textAlign: "center", color: "var(--muted)" }}>Aucun projet</td></tr>
                    )}
                </tbody>
            </table>
        </div>
    );
}
