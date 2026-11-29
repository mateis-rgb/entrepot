// Global setup vitest : pousse le schéma Prisma sur la DB de test entrepot_test
import { execFileSync } from "child_process";
import path from "path";
import dotenv from "dotenv";

export default function setup(): void {
    dotenv.config({ path: path.resolve(__dirname, "..", "..", ".env.test") });
    const dbUrl = process.env.DATABASE_URL ?? "";
    execFileSync("npx", ["prisma", "db", "push", "--skip-generate", "--accept-data-loss"], {
        cwd: path.resolve(__dirname, "..", ".."),
        env: { ...process.env, DATABASE_URL: dbUrl },
        stdio: "inherit",
    });
}
