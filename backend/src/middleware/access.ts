// Contrôle d'accès aux ressources projet (anti-IDOR) - Power of 10 : fonctions courtes, assertions
import { Request, Response, NextFunction } from "express";
import { getPrisma } from "../config/prisma";
import { UserRole } from "@prisma/client";
import { assert } from "../utils/power10";

// Un user accède à un projet s'il est ADMIN, créateur du projet, ou collaborateur du projet
export async function canAccessProject(userId: string, role: UserRole, projectId: string): Promise<boolean> {
    assert(userId.length > 0, "canAccessProject: userId vide");
    if (projectId.length === 0) return false;
    if (role === "ADMIN") return true;
    const prisma = getPrisma();
    const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: { createdById: true },
    });
    if (project === null) return false;
    if (project.createdById === userId) return true;
    const collab = await prisma.projectCollaborator.findUnique({
        where: { projectId_userId: { projectId, userId } },
    });
    return collab !== null;
}

function deny(res: Response): void {
    res.status(403).json({ success: false, error: "Accès refusé à cette ressource" });
}

// Clause Prisma de filtrage des listes : null pour ADMIN (voit tout), sinon créateur ou collaborateur
export function projectAccessWhere(userId: string, role: UserRole): Record<string, unknown> | null {
    if (role === "ADMIN") return null;
    return { OR: [{ createdById: userId }, { collaborators: { some: { userId } } }] };
}

// Middleware : le paramètre de route `paramName` doit désigner un projet auquel l'user a accès
export function requireProjectParam(paramName: string) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const user = req.authUser;
        if (user === undefined) { res.status(401).json({ success: false, error: "Non authentifié" }); return; }
        const projectId = req.params[paramName] ?? "";
        if (!(await canAccessProject(user.id, user.role, projectId))) { deny(res); return; }
        next();
    };
}

// Middleware : résout le projectId depuis une pièce jointe / un jalon / un commentaire référencé par :id
export function requireOwnedResourceAccess(kind: "attachment" | "milestone" | "comment") {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const user = req.authUser;
        if (user === undefined) { res.status(401).json({ success: false, error: "Non authentifié" }); return; }
        const id = req.params.id;
        if (id === undefined) { next(); return; } // route sans :id (ex: /project/:projectId) : déjà couverte ailleurs
        assert(id.length > 0, "requireOwnedResourceAccess: id vide");
        const prisma = getPrisma();
        let projectId: string | null = null;
        if (kind === "attachment") {
            const row = await prisma.attachment.findUnique({ where: { id }, select: { projectId: true } });
            projectId = row?.projectId ?? null;
        } else if (kind === "milestone") {
            const row = await prisma.milestone.findUnique({ where: { id }, select: { projectId: true } });
            projectId = row?.projectId ?? null;
        } else {
            const row = await prisma.comment.findUnique({ where: { id }, select: { projectId: true } });
            projectId = row?.projectId ?? null; // null = commentaire stock (global)
        }
        if (projectId === null && kind !== "comment") { deny(res); return; }
        if (projectId !== null && !(await canAccessProject(user.id, user.role, projectId))) { deny(res); return; }
        next();
    };
}

// Middleware pour /uploads : "stock/..." = public authentifié, "project_<uuid>/..." = accès projet requis
export function requireUploadAccess() {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const user = req.authUser;
        if (user === undefined) { res.status(401).json({ success: false, error: "Non authentifié" }); return; }
        const segs = req.path.split("/").filter((s) => s.length > 0);
        const first = segs[0] ?? "";
        if (first === "stock") { next(); return; }
        if (first.startsWith("project_")) {
            const projectId = first.slice("project_".length);
            if (!(await canAccessProject(user.id, user.role, projectId))) { deny(res); return; }
            next();
            return;
        }
        deny(res);
    };
}
