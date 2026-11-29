// Seed - crée un utilisateur admin au premier démarrage si aucun utilisateur n'existe
import { randomBytes } from "crypto";
import { getPrisma } from "../config/prisma";
import { hashPassword } from "../services/authService";
import { config } from "../config";

// Mots de passe faibles connus : jamais utilisés comme mot de passe admin
const WEAK_PASSWORDS = new Set(["admin123456", "password", "change-me", "changeme", "admin"]);

function isWeakPassword(p: string | undefined): boolean {
    return p === undefined || p.length < 10 || WEAK_PASSWORDS.has(p.toLowerCase());
}

function generatePassword(): string {
    return randomBytes(12).toString("base64url"); // 16 caractères
}

export async function seedAdmin(): Promise<void> {
    const prisma = getPrisma();
    const count = await prisma.user.count();
    if (count > 0) {
        console.log("[SEED] Des utilisateurs existent déjà, seed ignoré");
        return;
    }
    const email = process.env.ADMIN_EMAIL ?? "admin@entrepot.local";
    const envPassword = process.env.ADMIN_PASSWORD;
    const weak = isWeakPassword(envPassword);
    if (config.nodeEnv === "production" && weak) {
        throw new Error("[SEED] ADMIN_PASSWORD obligatoire en production (min 10 caractères, pas de valeur par défaut)");
    }
    // Jamais de mot de passe par défaut connu : si absent/faible en dev, on en génère un aléatoire affiché une fois
    const password = weak ? generatePassword() : (envPassword as string);
    const hash = await hashPassword(password);
    await prisma.user.create({
        data: {
            email,
            passwordHash: hash,
            name: "Administrateur",
            role: "ADMIN",
        },
    });
    console.log(`[SEED] Admin créé: ${email}`);
    if (weak) {
        console.log(`[SEED] Mot de passe généré aléatoirement (à changer après la première connexion): ${password}`);
    } else {
        console.log("[SEED] Change ce mot de passe après la première connexion !");
    }
}
