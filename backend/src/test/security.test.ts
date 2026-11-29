// Tests d'intégration : IDOR, headers de sécurité, CORS (Power of 10 : fonctions courtes)
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { bootTestApp, shutdownTestApp, login, cookieHeader, ADMIN, makeProjectBody } from "./helpers";

let app: Express;
let adminCookies = "";
let viewerCookies = "";
let viewerId = "";
let projectId = "";
let viewerEmail = "";

beforeAll(async () => {
    app = await bootTestApp();
    const adminLogin = await login(app, ADMIN.email, ADMIN.password);
    adminCookies = cookieHeader(adminLogin);
    // Email unique par run : idempotent même si la DB de test n'est pas vidée entre deux runs
    viewerEmail = `viewer-${Date.now()}@test.local`;
    // Crée un utilisateur VIEWER via la route admin
    const mk = await request(app).post("/api/admin/users").set("Cookie", adminCookies).send({
        email: viewerEmail, password: "Password12345", name: "Viewer", role: "VIEWER",
    });
    expect(mk.status).toBe(201);
    viewerId = mk.body.data.id as string;
    const vLogin = await login(app, viewerEmail, "Password12345");
    viewerCookies = cookieHeader(vLogin);
    // Crée un projet dont le viewer N'est PAS collaborateur
    const pc = await request(app).post("/api/projects").set("Cookie", adminCookies).send(makeProjectBody("Projet Secret"));
    expect(pc.status).toBe(201);
    projectId = pc.body.data.id as string;
});
afterAll(async () => { await shutdownTestApp(); });

describe("IDOR (contrôle d'accès projet)", () => {
    it("VIEWER non-collaborateur : GET /api/projects/:id -> 403", async () => {
        const res = await request(app).get(`/api/projects/${projectId}`).set("Cookie", viewerCookies);
        expect(res.status).toBe(403);
    });

    it("VIEWER non-collaborateur : liste des projets filtrée (vide)", async () => {
        const res = await request(app).get("/api/projects").set("Cookie", viewerCookies);
        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
    });

    it("VIEWER non-collaborateur : drive du projet -> 403", async () => {
        const res = await request(app).get(`/api/attachments/project/${projectId}`).set("Cookie", viewerCookies);
        expect(res.status).toBe(403);
    });

    it("VIEWER non-collaborateur : /uploads du projet -> 403", async () => {
        const res = await request(app).get(`/uploads/project_${projectId}/x.txt`).set("Cookie", viewerCookies);
        expect(res.status).toBe(403);
    });

    it("ADMIN : GET /api/projects/:id -> 200", async () => {
        const res = await request(app).get(`/api/projects/${projectId}`).set("Cookie", adminCookies);
        expect(res.status).toBe(200);
        expect(res.body.data.name).toBe("Projet Secret");
    });

    it("VIEWER ajouté collaborateur -> 200", async () => {
        const upd = await request(app).patch(`/api/projects/${projectId}`).set("Cookie", adminCookies).send({ collaboratorIds: [viewerId] });
        expect(upd.status).toBe(200);
        const res = await request(app).get(`/api/projects/${projectId}`).set("Cookie", viewerCookies);
        expect(res.status).toBe(200);
    });

    it("route inconnue -> 404 JSON", async () => {
        const res = await request(app).get("/api/nexistepas").set("Cookie", adminCookies);
        expect(res.status).toBe(404);
    });
});

describe("headers & CORS", () => {
    it("headers de sécurité présents", async () => {
        const res = await request(app).get("/health");
        expect(res.headers["x-content-type-options"]).toBe("nosniff");
        expect(res.headers["x-frame-options"]).toBe("DENY");
        expect(res.headers["content-security-policy"]).toContain("default-src 'self'");
        expect(res.headers["referrer-policy"]).toBe("no-referrer");
    });

    it("CORS : origine externe non autorisée (pas de ACAO)", async () => {
        const res = await request(app).options("/api/auth/login")
            .set("Origin", "http://evil.com")
            .set("Access-Control-Request-Method", "POST");
        expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    });

    it("CORS : localhost:5173 autorisé en dev/test", async () => {
        const res = await request(app).options("/api/auth/login")
            .set("Origin", "http://localhost:5173")
            .set("Access-Control-Request-Method", "POST");
        expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    });
});
