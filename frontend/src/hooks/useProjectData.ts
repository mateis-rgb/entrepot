// Charge toutes les données d'un projet (détail + stock + temps + activity + pièces jointes + jalons + collaborateurs)
import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";
import { Project, ProjectStockLink, StockItem, TimeEntry, ActivityLog, Attachment, Milestone, ProjectCollaborator } from "../types";

export interface ProjectData {
    project: Project | null;
    error: string | null;
    links: ProjectStockLink[];
    timeEntries: TimeEntry[];
    totalHours: number;
    logs: ActivityLog[];
    attachments: Attachment[];
    stockItems: StockItem[];
    milestones: Milestone[];
    collaboratorsCount: number;
    reload: () => void;
}

export function useProjectData(pid: string): ProjectData {
    const [project, setProject] = useState<Project | null>(null);
    const [links, setLinks] = useState<ProjectStockLink[]>([]);
    const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
    const [totalHours, setTotalHours] = useState(0);
    const [logs, setLogs] = useState<ActivityLog[]>([]);
    const [attachments, setAttachments] = useState<Attachment[]>([]);
    const [stockItems, setStockItems] = useState<StockItem[]>([]);
    const [milestones, setMilestones] = useState<Milestone[]>([]);
    const [collaboratorsCount, setCollaboratorsCount] = useState(0);
    const [error, setError] = useState<string | null>(null);

    const loadAll = useCallback((): void => {
        api.get<Project>(`/api/projects/${pid}`).then((r) => r.success ? setProject(r.data) : setError(r.error));
        api.get<ProjectStockLink[]>(`/api/projects/${pid}/stock`).then((r) => { if (r.success) setLinks(r.data); });
        api.get<{ entries: TimeEntry[]; totalHours: number }>(`/api/projects/${pid}/time`).then((r) => {
            if (r.success) { setTimeEntries(r.data.entries); setTotalHours(r.data.totalHours); }
        });
        api.get<ActivityLog[]>(`/api/projects/${pid}/activity`).then((r) => { if (r.success) setLogs(r.data); });
        api.get<Attachment[]>(`/api/attachments/project/${pid}`).then((r) => { if (r.success) setAttachments(r.data); });
        api.get<StockItem[]>("/api/stock?limit=500").then((r) => { if (r.success) setStockItems(r.data); });
        api.get<Milestone[]>(`/api/projects/${pid}/milestones`).then((r) => { if (r.success) setMilestones(r.data); });
        api.get<ProjectCollaborator[]>("/api/projects/" + pid + "/collaborators").then((r) => { if (r.success) setCollaboratorsCount(r.data.length); });
    }, [pid]);

    useEffect(() => { loadAll(); }, [loadAll]);

    return { project, error, links, timeEntries, totalHours, logs, attachments, stockItems, milestones, collaboratorsCount, reload: loadAll };
}
