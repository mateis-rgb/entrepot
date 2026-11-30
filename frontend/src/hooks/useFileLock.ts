// Verrou d'édition d'un fichier du drive : acquire au montage, heartbeat 30s, release à la fermeture + synchro WS
import { useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import { useNotifications } from "../context/NotificationContext";

export interface FileLockState {
    lockedById: string | null;
    lockedByName: string | null;
    lockedByMe: boolean;
    isLockedByOther: boolean;
}

const HEARTBEAT_MS = 30 * 1000;

export function useFileLock(attachmentId: string, canEdit: boolean): FileLockState {
    const { socket } = useNotifications();
    const [lock, setLock] = useState<{ id: string | null; name: string | null }>({ id: null, name: null });
    const mineRef = useRef(false);
    const [mine, setMine] = useState(false);

    useEffect(() => {
        if (!canEdit) return;
        let cancelled = false;
        // État initial + acquisition du verrou
        api.get<{ lockedById: string | null; lockedByName: string | null }>(`/api/attachments/${attachmentId}/lock`).then((r) => {
            if (cancelled || !r.success) return;
            setLock({ id: r.data.lockedById, name: r.data.lockedByName });
        });
        api.post(`/api/attachments/${attachmentId}/lock`, {}).then((r) => {
            if (cancelled) return;
            if (r.success) {
                mineRef.current = true;
                setMine(true);
                setLock({ id: (r.data as { lockedById: string }).lockedById, name: null });
            } else {
                // verrou détenu par un autre : on reste en lecture seule, on récupère le nom via le GET
                api.get<{ lockedById: string | null; lockedByName: string | null }>(`/api/attachments/${attachmentId}/lock`).then((g) => {
                    if (!cancelled && g.success) setLock({ id: g.data.lockedById, name: g.data.lockedByName });
                });
            }
        });
        const hb = setInterval(() => {
            if (mineRef.current) void api.post(`/api/attachments/${attachmentId}/lock`, {});
        }, HEARTBEAT_MS);
        return () => {
            cancelled = true;
            clearInterval(hb);
            if (mineRef.current) {
                mineRef.current = false;
                setMine(false);
                void api.delete(`/api/attachments/${attachmentId}/lock`);
            }
        };
    }, [attachmentId, canEdit]);

    // Synchro temps réel des verrous
    useEffect(() => {
        if (socket === null) return;
        const onLock = (p: { attachmentId: string; lockedById: string | null; lockedByName: string | null }): void => {
            if (p.attachmentId !== attachmentId) return;
            setLock({ id: p.lockedById, name: p.lockedByName });
        };
        socket.on("drive:lock", onLock);
        return () => { socket.off("drive:lock", onLock); };
    }, [socket, attachmentId]);

    return {
        lockedById: lock.id,
        lockedByName: lock.name,
        lockedByMe: lock.id !== null && mine,
        isLockedByOther: lock.id !== null && !mine,
    };
}
