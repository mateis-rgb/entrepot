// Verrou d'édition simultanée des fichiers du drive (anti "dernier écrivain gagne") - Power of 10
import { getPrisma } from "../config/prisma";
import { assert } from "../utils/power10";
import { emitGlobal } from "./socketService";

export const LOCK_TTL_MS = 30 * 60 * 1000; // un verrou sans heartbeat expire après 30 min

export interface LockInfo {
    attachmentId: string;
    lockedById: string | null;
    lockedByName: string | null;
    lockedAt: Date | null;
    expired: boolean;
}

async function getLockableAttachment(id: string) {
    const prisma = getPrisma();
    const att = await prisma.attachment.findUnique({
        where: { id },
        include: { lockedBy: { select: { id: true, name: true } } },
    });
    if (att === null || att.isFolder) throw new Error("Fichier introuvable");
    return att;
}

function isLockActive(att: { lockedById: string | null; lockedAt: Date | null }, now: Date): boolean {
    if (att.lockedById === null || att.lockedAt === null) return false;
    return now.getTime() - att.lockedAt.getTime() < LOCK_TTL_MS;
}

export async function getLockInfo(id: string): Promise<LockInfo> {
    const att = await getLockableAttachment(id);
    return {
        attachmentId: att.id,
        lockedById: att.lockedById,
        lockedByName: att.lockedBy?.name ?? null,
        lockedAt: att.lockedAt,
        expired: !isLockActive(att, new Date()),
    };
}

// Acquiert (ou renouvelle = heartbeat) le verrou. Refuse si un autre détient un verrou actif.
export async function acquireLock(id: string, userId: string, userName: string): Promise<LockInfo> {
    assert(id.length > 0 && userId.length > 0, "acquireLock: paramètres vides");
    const att = await getLockableAttachment(id);
    const now = new Date();
    if (att.lockedById !== null && att.lockedById !== userId && isLockActive(att, now)) {
        throw new Error(`Fichier verrouillé par ${att.lockedBy?.name ?? "un autre utilisateur"}`);
    }
    await getPrisma().attachment.update({ where: { id }, data: { lockedById: userId, lockedAt: now } });
    emitGlobal("drive:lock", { attachmentId: id, lockedById: userId, lockedByName: userName, lockedAt: now });
    return { attachmentId: id, lockedById: userId, lockedByName: userName, lockedAt: now, expired: false };
}

// Libère le verrou (propriétaire uniquement, ou ADMIN pour forcer)
export async function releaseLock(id: string, userId: string, isAdmin: boolean): Promise<LockInfo> {
    assert(id.length > 0 && userId.length > 0, "releaseLock: paramètres vides");
    const att = await getLockableAttachment(id);
    if (att.lockedById !== null && att.lockedById !== userId && !isAdmin) {
        throw new Error("Verrou détenu par un autre utilisateur");
    }
    await getPrisma().attachment.update({ where: { id }, data: { lockedById: null, lockedAt: null } });
    emitGlobal("drive:lock", { attachmentId: id, lockedById: null, lockedByName: null, lockedAt: null });
    return { attachmentId: id, lockedById: null, lockedByName: null, lockedAt: null, expired: false };
}

// Vérifie qu'un utilisateur peut écrire le fichier (détient le verrou actif, ou verrou libre/expiré, ou ADMIN)
export async function assertCanWrite(id: string, userId: string, isAdmin: boolean): Promise<void> {
    if (isAdmin) return;
    const att = await getLockableAttachment(id);
    if (att.lockedById !== null && att.lockedById !== userId && isLockActive(att, new Date())) {
        throw new Error(`Fichier verrouillé par ${att.lockedBy?.name ?? "un autre utilisateur"}`);
    }
}
