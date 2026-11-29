// Test WebSocket : connexion refusée sans session, acceptée avec cookie de session valide
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "http";
import { io as ioc, Socket } from "socket.io-client";
import type { Express } from "express";
import type { AddressInfo } from "net";
import { createServer } from "../app";
import { bootTestApp, shutdownTestApp, login, cookieHeader, ADMIN } from "./helpers";
import { initSocket } from "../services/socketService";

let app: Express;
let server: http.Server;
let port = 0;

function connectWith(cookie?: string): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
        const s: Socket = ioc(`http://127.0.0.1:${port}`, {
            transports: ["websocket"],
            reconnection: false,
            timeout: 5000,
            extraHeaders: cookie !== undefined ? { cookie } : {},
        });
        const done = (ok: boolean, error?: string): void => { s.disconnect(); resolve({ ok, error }); };
        s.on("connect", () => done(true));
        s.on("connect_error", (e: Error) => done(false, e.message));
        setTimeout(() => done(false, "timeout"), 8000);
    });
}

beforeAll(async () => {
    app = await bootTestApp();
    server = createServer(app) as http.Server;
    initSocket(server);
    await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", () => resolve()); });
    port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
    await new Promise<void>((resolve) => { server.close(() => resolve()); });
    await shutdownTestApp();
});

describe("WebSocket auth", () => {
    it("sans cookie de session -> refusé", async () => {
        const r = await connectWith();
        expect(r.ok).toBe(false);
    });

    it("avec cookie de session valide -> accepté", async () => {
        const res = await login(app, ADMIN.email, ADMIN.password);
        const r = await connectWith(cookieHeader(res));
        expect(r.ok).toBe(true);
    });

    it("cookie forgé (mauvaise signature) -> refusé", async () => {
        const res = await login(app, ADMIN.email, ADMIN.password);
        const forged = cookieHeader(res)
            .split("; ")
            .map((c) => c.startsWith("connect.sid=") ? "connect.sid=s:forged.deadbeef" : c)
            .join("; ");
        const r = await connectWith(forged);
        expect(r.ok).toBe(false);
    });
});
