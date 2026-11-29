// Service WebSocket - singleton Socket.io (Power of 10)
// Auth : le cookie de session connect.sid est vérifié (signature HMAC + store PG) — jamais de userId fourni par le client
import { Server as SocketIOServer, Socket } from "socket.io";
import { createHmac, timingSafeEqual } from "crypto";
import { config, isAllowedOrigin } from "../config";
import { sessionStore } from "../config/sessionStore";

let io: SocketIOServer | null = null;

function parseCookies(header: string | undefined): Record<string, string> {
    const out: Record<string, string> = {};
    if (header === undefined) return out;
    const parts = header.split(";");
    for (let i = 0; i < parts.length && i < 50; i++) {
        const part = parts[i];
        if (part === undefined) continue;
        const idx = part.indexOf("=");
        if (idx <= 0) continue;
        out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
    return out;
}

// express-session signe le cookie "s:<sid>.<hmac-sha256-base64>" — on re-vérifie la signature avant de lire le store
function unsignSessionCookie(signed: string): string | null {
    if (!signed.startsWith("s:")) return null;
    const body = signed.slice(2);
    const idx = body.lastIndexOf(".");
    if (idx <= 0) return null;
    const sid = body.slice(0, idx);
    const sig = body.slice(idx + 1);
    // cookie-signature tronque les "=" de fin du base64
    const expected = createHmac("sha256", config.sessionSecret).update(sid).digest("base64").replace(/=+$/, "");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return sid;
}

async function userIdFromHandshake(cookieHeader: string | undefined): Promise<string | null> {
    const sid = unsignSessionCookie(parseCookies(cookieHeader)["connect.sid"] ?? "");
    if (sid === null) return null;
    const sess = await new Promise<Record<string, unknown> | null>((resolve) => {
        sessionStore.get(sid, (err: Error | null, s?: unknown) => {
            if (err !== null || s === undefined || s === null) { resolve(null); return; }
            resolve(s as Record<string, unknown>);
        });
    });
    const userId = sess?.userId;
    return typeof userId === "string" && userId.length > 0 ? userId : null;
}

export function initSocket(server: unknown): SocketIOServer {
    if (io === null) {
        io = new SocketIOServer(server as never, {
            cors: { origin: (origin, cb) => cb(null, isAllowedOrigin(origin)), credentials: true },
        });
        io.use((socket: Socket, next: (err?: Error) => void) => {
            userIdFromHandshake(socket.handshake.headers.cookie)
                .then((userId) => {
                    if (userId === null) { next(new Error("Non authentifié")); return; }
                    socket.data.userId = userId; // posé par le serveur, jamais par le client
                    socket.join(`user:${userId}`);
                    socket.join("global");
                    next();
                })
                .catch(() => next(new Error("Non authentifié")));
        });
    }
    return io;
}

export function getIO(): SocketIOServer | null {
    return io;
}

// Émet à tous les clients connectés
export function emitGlobal(event: string, payload: unknown): void {
    if (io !== null) io.to("global").emit(event, payload);
}

// Émet à un utilisateur spécifique (ex: notification)
export function emitToUser(userId: string, event: string, payload: unknown): void {
    if (io !== null) io.to(`user:${userId}`).emit(event, payload);
}
