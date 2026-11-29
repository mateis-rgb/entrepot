// Helpers de test : boot de l'app sur la DB de test + login + extraction des cookies
import request from "supertest";
import type { Express } from "express";
import type { Response } from "supertest";
import { buildApp } from "../app";
import { getPrisma, disconnectPrisma } from "../config/prisma";
import { seedDefaultConfigs } from "../services/configService";
import { seedAdmin } from "../utils/seed";
import { resolveStorageDir } from "../services/storageService";

export const ADMIN = { email: "admin@test.local", password: "TestPassword123" };

export async function bootTestApp(): Promise<Express> {
    await getPrisma().$connect();
    await seedDefaultConfigs();
    await resolveStorageDir();
    await seedAdmin();
    return buildApp();
}

export async function shutdownTestApp(): Promise<void> {
    await disconnectPrisma();
}

export async function login(app: Express, email: string, password: string): Promise<Response> {
    return request(app).post("/api/auth/login").send({ email, password });
}

// Cookie header rejouable (connect.sid + refresh_token) depuis une réponse login/register
export function cookieHeader(res: Response): string {
    const setCookies = (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
    return setCookies.map((c) => c.split(";")[0]).join("; ");
}

export function makeProjectBody(name: string, collaboratorIds: string[] = []): Record<string, unknown> {
    return { name, description: "projet de test", status: "En étude", client: "", tags: [], type: "", collaboratorIds };
}
