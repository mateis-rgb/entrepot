// Page détail projet - onglets en routes /projects/:id/:tab (dashboard|stock|planning|drive|settings) (Power of 10 R4)
import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AppContext";
import ProjectTabs, { ProjectTabId, PROJECT_TAB_IDS, tabModule } from "../components/projects/ProjectTabs";
import { useModules } from "../context/ModulesContext";
import ProjectTabsContent from "../components/projects/ProjectTabsContent";
import ProjectHeader from "../components/projects/ProjectHeader";
import { useProjectData } from "../hooks/useProjectData";

export default function ProjectDetail(): JSX.Element {
    const { id, tab: tabParam } = useParams<{ id: string; tab?: string }>();
    const pid = id ?? "";
    const navigate = useNavigate();
    const { user } = useAuth();
    const d = useProjectData(pid);

    // Onglet actif lu depuis l'URL ; URL sans onglet -> redirection canonique vers /dashboard
    const { enabled } = useModules();
    const tab: ProjectTabId = PROJECT_TAB_IDS.includes(tabParam as ProjectTabId) ? (tabParam as ProjectTabId) : "dashboard";
    // détail du projet replié par défaut hors du dashboard (on ne voit que la première ligne)
    const [headerCollapsed, setHeaderCollapsed] = useState<boolean>(tab !== "dashboard");
    useEffect(() => { setHeaderCollapsed(tab !== "dashboard"); }, [tab]);
    useEffect(() => {
        const valid = tabParam !== undefined && PROJECT_TAB_IDS.includes(tabParam as ProjectTabId);
        const mod = valid ? tabModule(tabParam as ProjectTabId) : null;
        const shared = d.collaboratorsCount >= 1; // onglet commentaires réservé aux projets partagés
        if (!valid || (mod !== null && !enabled(mod)) || (tabParam === "comments" && !shared)) {
            navigate(`/projects/${pid}/dashboard`, { replace: true });
        }
    }, [tabParam, pid, navigate, enabled, d.collaboratorsCount]);

    if (d.error !== null) return <p style={{ color: "var(--danger)" }}>{d.error}</p>;
    if (d.project === null) return <p>Chargement...</p>;

    const stockNames: Record<string, string> = {};
    d.stockItems.forEach((s) => { stockNames[s.id] = `${s.name} (${s.reference})`; });

    return (
        <div>
            <ProjectHeader project={d.project} milestones={d.milestones}
                canEdit={user !== null && user.role !== "VIEWER"} onUpdated={d.reload}
                collapsed={headerCollapsed} onToggleCollapse={() => setHeaderCollapsed((v) => !v)} />
            <div style={{ marginTop: "1.25rem" }}>
                <ProjectTabs active={tab} onChange={(t) => navigate(`/projects/${pid}/${t}`)} showComments={d.collaboratorsCount >= 1} />
            </div>
            <ProjectTabsContent tab={tab} pid={pid} project={d.project} links={d.links} stockItems={d.stockItems}
                stockNames={stockNames} milestones={d.milestones} timeEntries={d.timeEntries} totalHours={d.totalHours}
                logs={d.logs} attachments={d.attachments} canEdit={user !== null && user.role !== "VIEWER"}
                isAdmin={user?.role === "ADMIN"} onChanged={d.reload} />
        </div>
    );
}
