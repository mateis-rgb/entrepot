// Diagramme de Gantt custom - vues semaine/mois/année, largeur px explicite, mode lecture/édition (Power of 10 R4)
import { useEffect, useRef, useState } from "react";
import { Milestone } from "../../types";
import { useTranslation } from "../../i18n/I18nContext";
import GanttBar from "./GanttBar";
import GanttHeader from "./GanttHeader";
import GanttToolbar from "./GanttToolbar";
import { GanttView, buildTicks, orderMilestones, computeGanttRange, GanttRange, rootIds, childCounts, countDescendants } from "./ganttUtils";
import type { ResizeSide } from "../../hooks/useResizeDrag";

interface Props {
    milestones: Milestone[];
    selectedId: string | null;
    editMode: boolean; // true = drag/resize autorisés (déjà combiné avec canEdit)
    minDate?: string | null; // date de début du projet (borne le Gantt)
    maxDate?: string | null; // date de fin du projet (borne le Gantt)
    onSelect: (id: string) => void;
    onMove: (id: string, dayOffset: number) => void;
    onResize: (id: string, side: ResizeSide, dayOffset: number) => void;
    maxHeight?: string; // limite la hauteur du bloc (aperçu dans une modale) avec scroll interne
}

const PAD_UNITS = 1; // marge d'une unité de vue avant le début
const MIN_WIDTH = 600;

type Range = GanttRange;

function computeRange(milestones: Milestone[], view: GanttView, minDate: string | null | undefined, maxDate: string | null | undefined, minWidth: number): Range {
    const bounded = minDate != null && maxDate != null && minDate !== "" && maxDate !== "";
    const starts = bounded ? [new Date(minDate as string).getTime()] : milestones.map((m) => new Date(m.startDate).getTime());
    const ends = bounded ? [new Date(maxDate as string).getTime()] : milestones.map((m) => new Date(m.endDate).getTime());
    return computeGanttRange(Math.min(...starts), Math.max(...ends), view, PAD_UNITS, Math.max(MIN_WIDTH, minWidth));
}

interface LanesProps {
    milestones: Milestone[];
    collapsed: Set<string>;
    pct: (t: number) => number;
    pctPerDay: number;
    selectedId: string | null;
    editMode: boolean;
    onSelect: (id: string) => void;
    onMove: (id: string, dayOffset: number) => void;
    onResize: (id: string, side: ResizeSide, dayOffset: number) => void;
    onToggleCollapse: (id: string) => void;
}

function GanttLanes(p: LanesProps): JSX.Element {
    const flat = orderMilestones(p.milestones, p.collapsed);
    const roots = rootIds(p.milestones);
    const ccounts = childCounts(p.milestones);
    return (
        <>
            {flat.map((fm, i, arr) => (
                <GanttBar key={fm.m.id} milestone={fm.m} depth={fm.depth} pct={p.pct} pctPerDay={p.pctPerDay}
                    isSel={fm.m.id === p.selectedId}
                    // pas de ligne de séparation à l'intérieur d'un groupe parent + sous-jalons (même racine)
                    showBorder={i < arr.length - 1 && roots.get(fm.m.id) !== roots.get(arr[i + 1]?.m.id ?? "")}
                    canEdit={p.editMode} onSelect={p.onSelect} onMove={p.onMove} onResize={p.onResize}
                    childCount={ccounts.get(fm.m.id) ?? 0}
                    isCollapsed={p.collapsed.has(fm.m.id)}
                    hiddenCount={p.collapsed.has(fm.m.id) ? countDescendants(p.milestones, fm.m.id) : 0}
                    onToggleCollapse={() => p.onToggleCollapse(fm.m.id)}
                />
            ))}
        </>
    );
}

export default function GanttChart(props: Props): JSX.Element {
    const { milestones, selectedId, editMode, minDate, maxDate, onSelect, onMove, onResize, maxHeight } = props;
    const { t } = useTranslation();
    const [view, setView] = useState<GanttView>("week");
    const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
    const wrapRef = useRef<HTMLDivElement>(null);
    const [wrapW, setWrapW] = useState(0);
    useEffect(() => {
        const el = wrapRef.current;
        if (el === null) return;
        const ro = new ResizeObserver((entries) => {
            setWrapW(Math.floor((entries[0]?.contentRect.width ?? 0)));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []); // parents dont les sous-jalons sont repliés

    if (milestones.length === 0) {
        return (
            <p style={{ color: "var(--muted)", fontSize: "0.9rem", textAlign: "center", padding: "3rem" }}>
                {t("gantt.empty")}
            </p>
        );
    }

    const r = computeRange(milestones, view, minDate, maxDate, wrapW - 4); // -4 = bordure 2px ; grand écran = le gantt remplit la page
    const rangeEnd = r.rangeStart + r.rangeMs;
    const ticks = buildTicks(r.rangeStart, rangeEnd, view);
    const todayPct = Math.min(100, Math.max(0, r.pct(Date.now())));

    return (
        <div>
            <GanttToolbar view={view} onView={setView} />
            <div ref={wrapRef} style={{
                overflow: "auto", maxHeight: maxHeight, border: "2px solid var(--ink)",
                background: "var(--surface)",
                boxShadow: "none",
            }}>
                <GanttHeader width={r.width} ticks={ticks} pct={r.pct} rangeEnd={rangeEnd} todayPct={todayPct} />
                <div style={{ position: "relative", width: `${r.width}px` }}>
                    {/* trait du jour courant sur toute la hauteur du planning (même style que le header) */}
                    <div style={{ position: "absolute", left: `${todayPct}%`, top: 0, bottom: 0, width: "2px", background: "var(--danger)", zIndex: 4, pointerEvents: "none" }} />
                    <GanttLanes milestones={milestones} collapsed={collapsed} pct={r.pct} pctPerDay={r.pctPerDay}
                        selectedId={selectedId} editMode={editMode} onSelect={onSelect} onMove={onMove} onResize={onResize}
                        onToggleCollapse={(id) => setCollapsed((prev) => {
                            const next = new Set(prev);
                            if (next.has(id)) next.delete(id); else next.add(id);
                            return next;
                        })} />
                </div>
            </div>
        </div>
    );
}
