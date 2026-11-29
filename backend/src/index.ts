// L'Entrepôt Backend - Point d'entrée HTTPS + WebSocket (bootstrap uniquement, l'app est dans app.ts)
// Power of 10 : initialisation linéaire, pas de récursivité
import { config } from "./config";
import { buildApp, createServer } from "./app";
import { getPrisma, disconnectPrisma } from "./config/prisma";
import { seedDefaultConfigs } from "./services/configService";
import { seedAdmin } from "./utils/seed";
import { resolveStorageDir } from "./services/storageService";
import { startBackupScheduler } from "./services/backupService";
import { startAlertJob } from "./services/alertService";
import { checkAndNotify } from "./services/updateService";
import { log } from "./services/logService";
import { runAutoMigrate } from "./utils/migrate";
import { initSocket } from "./services/socketService";

async function bootstrap(): Promise<void> {
    runAutoMigrate();
    const prisma = getPrisma();
    await prisma.$connect();
    console.log("[DB] PostgreSQL connecté");
    log("info", "[DB] PostgreSQL connecté");
    await seedDefaultConfigs();
    await resolveStorageDir();
    await seedAdmin();
    startBackupScheduler();
    startAlertJob(); // alertes proactives (jalons J-3/J-1/retard, conflits stock, seuils) toutes les heures
    void checkAndNotify(true); // check de mise à jour au boot (notifie les admins si dispo)

    const app = buildApp();
    const server = createServer(app);
    initSocket(server);
    const proto = config.https ? "https" : "http";
    server.listen(config.port, () => {
        const msg = `[SERVER] L'Entrepôt démarré sur ${proto}://localhost:${config.port} ${config.https ? "🔒" : ""}`;
        console.log(msg);
        log("info", msg);
    });
}

function shutdown(signal: string): void {
    console.log(`\n[SHUTDOWN] ${signal}, arrêt...`);
    disconnectPrisma().then(() => process.exit(0)).catch(() => process.exit(1));
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

bootstrap().catch((err: Error) => {
    console.error("[FATAL]", err.message);
    process.exit(1);
});
