// Tests d'intégration : verrou d'édition simultanée des fichiers drive
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { bootTestApp, shutdownTestApp, login, cookieHeader, ADMIN, makeProjectBody } from "./helpers";

let app: Express;
let adminCookies = "";
let viewerCookies = "";
let projectId = "";
let fileId = "";
let viewerEmail = "";

beforeAll(async () => {
    app = await bootTestApp();
    adminCookies = cookieHeader(await login(app, ADMIN.email, ADMIN.password));
    viewerEmail = `lockviewer-${Date.now()}@test.local`;
    const mk = await request(app).post("/api/admin/users").set("Cookie", adminCookies).send({
        email: viewerEmail, password: "Password12345", name: "LockEditor", role: "EDITOR",
    });
    viewerCookies = cookieHeader(await login(app, viewerEmail, "Password12345"));
    const pc = await request(app).post("/api/projects").set("Cookie", adminCookies).send(makeProjectBody("Projet Lock"));
    projectId = pc.body.data.id as string;
    // viewer collaborateur du projet
    await request(app).patch(`/api/projects/${projectId}`).set("Cookie", adminCookies).send({ collaboratorIds: [mk.body.data.id] });
    // upload d'un fichier texte
    const up = await request(app).post(`/api/attachments/project/${projectId}`).set("Cookie", adminCookies)
        .attach("file", Buffer.from("# hello"), { filename: "test.md", contentType: "text/markdown" });
    expect(up.status).toBe(201);
    fileId = up.body.data.id as string;
});
afterAll(async () => { await shutdownTestApp(); });

describe("verrou d'édition drive", () => {
    it("admin acquiert le verrou", async () => {
        const r = await request(app).post(`/api/attachments/${fileId}/lock`).set("Cookie", adminCookies);
        expect(r.status).toBe(200);
        expect(r.body.data.lockedById).toBeTruthy();
    });

    it("viewer ne peut pas acquérir un verrou actif", async () => {
        const r = await request(app).post(`/api/attachments/${fileId}/lock`).set("Cookie", viewerCookies);
        expect(r.status).toBe(409);
    });

    it("viewer ne peut pas écrire un fichier verrouillé", async () => {
        const r = await request(app).put(`/api/attachments/content/${fileId}`).set("Cookie", viewerCookies).send({ content: "pirate" });
        expect(r.status).toBe(400);
        expect(r.body.error).toContain("verrouillé");
    });

    it("admin libère le verrou, viewer peut alors verrouiller et écrire", async () => {
        const rel = await request(app).delete(`/api/attachments/${fileId}/lock`).set("Cookie", adminCookies);
        expect(rel.status).toBe(200);
        const lock = await request(app).post(`/api/attachments/${fileId}/lock`).set("Cookie", viewerCookies);
        expect(lock.status).toBe(200);
        const w = await request(app).put(`/api/attachments/content/${fileId}`).set("Cookie", viewerCookies).send({ content: "contenu viewer" });
        expect(w.status).toBe(200);
    });

    it("viewer non-collaborateur : lock -> 403 (IDOR)", async () => {
        const pc = await request(app).post("/api/projects").set("Cookie", adminCookies).send(makeProjectBody("Projet Other"));
        const otherId = pc.body.data.id as string;
        const up = await request(app).post(`/api/attachments/project/${otherId}`).set("Cookie", adminCookies)
            .attach("file", Buffer.from("x"), { filename: "a.md", contentType: "text/markdown" });
        const r = await request(app).post(`/api/attachments/${up.body.data.id}/lock`).set("Cookie", viewerCookies);
        expect(r.status).toBe(403);
    });
});
