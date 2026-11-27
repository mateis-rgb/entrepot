// Modale de suggestion Gantt "basée sur les habitudes" - aperçu lecture seule + apply (Power of 10 R4)
import { useState } from "react";
import { useTranslation } from "../../i18n/I18nContext";
import { api } from "../../services/api";
import { GanttSuggestion, Milestone, SuggestedMilestone } from "../../types";
import Modal from "../ui/Modal";
import GanttChart from "./GanttChart";

const COLORS = ["#ffd600", "#4d9fff", "#3ddc68", "#ff6b9d", "#b967ff", "#ff8c1a"];

export function suggestedToMilestones(suggested: SuggestedMilestone[]): Milestone[] {
    const MAX_SUG = 30; // borne R2
    return suggested.slice(0, MAX_SUG).map((s, i) => ({
        id: "sug-" + i,
        projectId: "",
        parentId: null,
        name: s.name,
        description: "",
        startDate: s.startDate,
        endDate: s.endDate,
        color: COLORS[i % COLORS.length] as string,
        createdAt: "",
        updatedAt: "",
    }));
}

interface Props {
    projectId: string;
    suggestion: GanttSuggestion;
    canEdit: boolean;
    onClose: () => void;   // ignorer (marque "vu")
    onApplied: () => void; // appliqué (marque "vu" + recharge)
}

export default function GanttSuggestionModal(props: Props): JSX.Element {
    const { projectId, suggestion, canEdit, onClose, onApplied } = props;
    const { t } = useTranslation();
    const [busy, setBusy] = useState(false);
    const ms = suggestedToMilestones(suggestion.suggested);
    const first = ms[0];
    const last = ms[ms.length - 1];

    const ignore = (): void => {
        void api.post(`/api/projects/${projectId}/gantt-suggestion/seen`, {});
        onClose();
    };
    const apply = async (): Promise<void> => {
        setBusy(true);
        await api.post(`/api/projects/${projectId}/gantt-suggestion/apply`, {});
        setBusy(false);
        onApplied();
    };

    return (
        <Modal title={t("gantt.suggestionTitle")} onClose={ignore} wide>
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.85rem" }}>{t("gantt.suggestionSubtitle")}</p>
                {first !== undefined && last !== undefined && (
                    <GanttChart milestones={ms} selectedId={null} editMode={false} maxHeight="38vh"
                        minDate={first.startDate} maxDate={last.endDate}
                        onSelect={() => {}} onMove={() => {}} onResize={() => {}} />
                )}
                <div style={{ maxHeight: "180px", overflowY: "auto", border: "2px solid var(--ink)" }}>
                    {suggestion.suggested.map((s, i) => (
                        <div key={i} style={{ display: "flex", gap: "0.6rem", alignItems: "center", padding: "0.4rem 0.75rem", borderBottom: "1px solid var(--ink)", fontSize: "0.85rem" }}>
                            <span style={{ width: "12px", height: "12px", background: COLORS[i % COLORS.length], border: "2px solid var(--ink)", flexShrink: 0 }} />
                            <strong>{s.name}</strong>
                            <span className="mono" style={{ color: "var(--muted)", fontSize: "0.72rem" }}>
                                {new Date(s.startDate).toLocaleDateString("fr-FR")} -&gt; {new Date(s.endDate).toLocaleDateString("fr-FR")} · {s.days}j · {t("gantt.suggestionBasedOn")} {s.basedOn} {t("gantt.suggestionProjects")}
                            </span>
                        </div>
                    ))}
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                    <button className="btn" onClick={ignore}>{t("gantt.suggestionIgnore")}</button>
                    {canEdit && (
                        <button className="btn" disabled={busy} onClick={() => void apply()}>{t("gantt.suggestionApply")}</button>
                    )}
                </div>
            </div>
        </Modal>
    );
}
