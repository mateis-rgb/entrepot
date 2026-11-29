// Tests d'intégration : authentification, session, refresh token (Power of 10 : fonctions courtes)
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { bootTestApp, shutdownTestApp, login, cookieHeader, ADMIN } from "./helpers";

let app: Express;

beforeAll(async () => { app = await bootTestApp(); });
afterAll(async () => { await shutdownTestApp(); });

describe("auth", () => {
    it("login admin OK + cookies posés", async () => {
        const res = await login(app, ADMIN.email, ADMIN.password);
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.role).toBe("ADMIN");
        expect(cookieHeader(res)).toContain("connect.sid=");
        expect(cookieHeader(res)).toContain("refresh_token=");
    });

    it("login mauvais mot de passe -> 401", async () => {
        const res = await login(app, ADMIN.email, "mauvais-mot-de-passe");
        expect(res.status).toBe(401);
    });

    it("/api/auth/me sans session -> 401", async () => {
        const res = await request(app).get("/api/auth/me");
        expect(res.status).toBe(401);
    });

    it("register avec role=ADMIN -> créé VIEWER (pas d'élévation de privilège)", async () => {
        const res = await request(app).post("/api/auth/register").send({
            email: `pirate-${Date.now()}@test.local`, password: "Password12345", name: "Pirate", role: "ADMIN",
        });
        expect(res.status).toBe(201);
        expect(res.body.data.role).toBe("VIEWER");
        const me = await request(app).get("/api/auth/me").set("Cookie", cookieHeader(res));
        expect(me.body.data.role).toBe("VIEWER");
    });

    it("register mot de passe < 10 -> 400", async () => {
        const res = await request(app).post("/api/auth/register").send({
            email: `court-${Date.now()}@test.local`, password: "abc", name: "Court",
        });
        expect(res.status).toBe(400);
    });

    it("refresh token : rotation OK, ancien token révoqué", async () => {
        const res = await login(app, ADMIN.email, ADMIN.password);
        const cookies = cookieHeader(res);
        const r1 = await request(app).post("/api/auth/refresh").set("Cookie", cookies);
        expect(r1.status).toBe(200);
        // l'ancien refresh token ne doit plus fonctionner (rotation)
        const r2 = await request(app).post("/api/auth/refresh").set("Cookie", cookies);
        expect(r2.status).toBe(401);
    });

    it("logout révoque les refresh tokens", async () => {
        const res = await login(app, ADMIN.email, ADMIN.password);
        const cookies = cookieHeader(res);
        const out = await request(app).post("/api/auth/logout").set("Cookie", cookies);
        expect(out.status).toBe(200);
        const r = await request(app).post("/api/auth/refresh").set("Cookie", cookies);
        expect(r.status).toBe(401);
    });
});
