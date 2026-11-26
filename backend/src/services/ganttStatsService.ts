// Stats Gantt par utilisateur pour la prédiction "basée sur les habitudes" (Power of 10 : R2 borné, R4 court)
import { getPrisma } from "../config/prisma";
import { MAX_ITERATIONS } from "../utils/power10";

export interface GanttStatItem {
    key: string;        // nom normalisé (insensible à la casse)
    name: string;       // nom affiché le plus fréquent
    count: number;      // nb de projets l'ayant utilisé
    avgDays: number;
    medianDays: number;
    avgOrder: number;   // position moyenne dans le gantt
}

export interface SuggestedMilestone {
    name: string;
    startDate: string;  // ISO
    endDate: string;    // ISO
    days: number;
    basedOn: number;
}

const MAX_GROUPS = 60;       // borne R2 : nb max de types de jalons
const MAX_SUGGESTED = 30;    // borne R2 : nb max de jalons suggérés
const DAY_MS = 24 * 3600 * 1000;

// normalisation insensible à la casse + espaces
 export function normalizeMilestoneName(name: string): string {
    return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function median(sorted: number[]): number {
    if (sorted.length === 0) return 0;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] as number + (sorted[mid] as number)) / 2 : (sorted[mid] as number);
}

// Projets de l'utilisateur (créateur ou collaborateur) avec analyse autorisée, non archivés/annulés
async function userProjectsWithAnalysis(userId: string, type: string): Promise<{ id: string; milestones: { name: string; startDate: Date; endDate: Date }[] }[]> {
    return getPrisma().project.findMany({
        where: {
            allowGanttAnalysis: true,
            status: { notIn: ["Archivé", "Annulé"] },
            ...(type !== "" ? { type } : {}),
            OR: [{ createdById: userId }, { collaborators: { some: { userId } } }],
        },
        select: { id: true, milestones: { select: { name: true, startDate: true, endDate: true }, orderBy: { startDate: "asc" } } },
        take: MAX_ITERATIONS,
    });
}

interface Group { display: Map<string, number>; days: number[]; orders: number[]; }

export async function getGanttStats(userId: string, type: string): Promise<GanttStatItem[]> {
    const projects = await userProjectsWithAnalysis(userId, type);
    const groups = new Map<string, Group>();
    for (const p of projects) {
        const ms = p.milestones.slice(0, MAX_SUGGESTED * 2);
        for (let i = 0; i < ms.length; i++) {
            const m = ms[i] as { name: string; startDate: Date; endDate: Date };
            const key = normalizeMilestoneName(m.name);
            if (key === "") continue;
            let g = groups.get(key);
            if (g === undefined) { g = { display: new Map(), days: [], orders: [] }; groups.set(key, g); }
            g.days.push(Math.max(1, Math.round((m.endDate.getTime() - m.startDate.getTime()) / DAY_MS)));
            g.orders.push(i);
            g.display.set(m.name, (g.display.get(m.name) ?? 0) + 1);
        }
        if (groups.size >= MAX_GROUPS) break;
    }
    const out: GanttStatItem[] = [];
    for (const [key, g] of groups) {
        const days = [...g.days].sort((a, b) => a - b);
        const avg = g.days.reduce((a, b) => a + b, 0) / Math.max(1, g.days.length);
        const orders = [...g.orders].sort((a, b) => a - b);
        let display = key;
        let best = -1;
        for (const [n, c] of g.display) { if (c > best) { best = c; display = n; } }
        out.push({ key, name: display, count: g.days.length, avgDays: Math.round(avg * 10) / 10, medianDays: median(days), avgOrder: Math.round((orders.reduce((a, b) => a + b, 0) / Math.max(1, orders.length)) * 100) / 100 });
    }
    out.sort((a, b) => a.avgOrder - b.avgOrder);
    return out.slice(0, MAX_GROUPS);
}

// Enchaîne les jalons suggérés à partir d'une date de début (médiane = robuste aux valeurs aberrantes)
export async function buildSuggestedGantt(userId: string, type: string, startISO: string): Promise<SuggestedMilestone[]> {
    const stats = await getGanttStats(userId, type);
    const out: SuggestedMilestone[] = [];
    let cursor = new Date(startISO).getTime();
    if (Number.isNaN(cursor)) cursor = Date.now();
    for (const s of stats.slice(0, MAX_SUGGESTED)) {
        const days = Math.max(1, Math.round(s.medianDays));
        const end = cursor + days * DAY_MS;
        out.push({ name: s.name, startDate: new Date(cursor).toISOString(), endDate: new Date(end).toISOString(), days, basedOn: s.count });
        cursor = end;
    }
    return out;
}
