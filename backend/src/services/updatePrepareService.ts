// Préparation NON DESTRUCTRICE d'une mise à jour : backup + téléchargement du tag + sha256 + commandes guidées
// Aucun apply automatique (volontairement) : l'admin exécute les commandes lui-même après revue.
import { createHash } from "crypto";
import { exec } from "child_process";
import fs from "fs";
import path from "path";
import { config } from "../config";
import { runBackup } from "./backupService";
import { assert } from "../utils/power10";

const MAX_TARBALL = 100 * 1024 * 1024; // 100 Mo max pour le tarball source
const FETCH_TIMEOUT_MS = 90_000;

export interface PreparedUpdate {
    tag: string;
    dir: string;
    backupSql: string;
    uploadsTar: string | null;
    tarball: string;
    sha256: string;
    sizeBytes: number;
    mode: "docker" | "git";
    commands: string[];
}

function safeTag(tag: string): string {
    assert(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(tag), "Tag invalide (caractères autorisés: A-Z a-z 0-9 . _ -)");
    return tag;
}

function safeRepo(repo: string): string {
    assert(/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo), "Repo invalide (format owner/name)");
    return repo;
}

function execAsync(cmd: string, env: NodeJS.ProcessEnv): Promise<void> {
    return new Promise((resolve, reject) => {
        exec(cmd, { timeout: 300000, env }, (error, _o, stderr) => {
            if (error !== null) { reject(new Error(stderr || error.message)); return; }
            resolve();
        });
    });
}

// Archive tar.gz du dossier d'uploads (si non vide)
async function backupUploads(dir: string, storageDir: string): Promise<string | null> {
    if (!fs.existsSync(storageDir)) return null;
    const entries = fs.readdirSync(storageDir);
    if (entries.length === 0) return null;
    const out = path.join(dir, "uploads.tar.gz");
    await execAsync(`tar czf '${out}' -C '${storageDir}' .`, process.env);
    return out;
}

// Télécharge le tarball source du tag et calcule son sha256
async function downloadTarball(repo: string, tag: string, dest: string): Promise<{ sizeBytes: number; sha256: string }> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
        const res = await fetch(`https://codeload.github.com/${repo}/tar.gz/refs/tags/${tag}`, {
            headers: { "User-Agent": "entrepot-updater" },
            signal: ctrl.signal,
            redirect: "follow",
        });
        if (!res.ok) throw new Error(`Téléchargement: HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        assert(buf.length > 0 && buf.length <= MAX_TARBALL, `Taille du tarball invalide (${buf.length} octets)`);
        fs.writeFileSync(dest, buf);
        return { sizeBytes: buf.length, sha256: createHash("sha256").update(buf).digest("hex") };
    } finally {
        clearTimeout(timer);
    }
}

function buildCommands(tag: string, mode: "docker" | "git"): string[] {
    if (mode === "docker") {
        return [
            `docker compose pull`,
            `docker compose up -d --build`,
            `# si les images du tag ne sont pas publiées, rebuild from source :`,
            `git fetch origin ${tag} && git checkout ${tag} && docker compose up -d --build`,
        ];
    }
    return [
        `git fetch origin ${tag}`,
        `git checkout ${tag}`,
        `cd backend && npm ci && npx prisma migrate deploy && npm run build && cd ..`,
        `cd frontend && npm ci && npm run build && cd ..`,
        `# puis redémarrer le backend (pm2 / systemd / restart du process)`,
    ];
}

// Orchestration : backup BDD + uploads, téléchargement du tag, rapport + commandes (rien n'est appliqué)
export async function prepareUpdate(rawTag: string, rawRepo: string, storageDir: string): Promise<PreparedUpdate> {
    const tag = safeTag(rawTag);
    const repo = safeRepo(rawRepo);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const dir = path.resolve(config.backupDir, `update-${tag}-${stamp}`);
    fs.mkdirSync(dir, { recursive: true });

    const dumpPath = await runBackup();
    const backupSql = path.join(dir, path.basename(dumpPath));
    fs.copyFileSync(dumpPath, backupSql);

    const uploadsTar = await backupUploads(dir, storageDir);

    const tarball = path.join(dir, `source-${tag}.tar.gz`);
    const { sizeBytes, sha256 } = await downloadTarball(repo, tag, tarball);

    const mode: "docker" | "git" = fs.existsSync("/.dockerenv") ? "docker" : "git";
    return { tag, dir, backupSql, uploadsTar, tarball, sha256, sizeBytes, mode, commands: buildCommands(tag, mode) };
}
