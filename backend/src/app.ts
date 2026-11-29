// Construction de l'app Express (séparée du bootstrap pour les tests) - Power of 10 : fonctions courtes
import express, { Express, Request, Response, NextFunction } from "express";
import session from "express-session";
import RateLimit from "express-rate-limit";
import cookieParser from "cookie-parser";
import cors from "cors";
import https from "https";
import http from "http";
import fs from "fs";
import path from "path";
import { config, isAllowedOrigin } from "./config";
import { sessionStore } from "./config/sessionStore";
import { requireAuth } from "./middleware/auth";
import { requireUploadAccess } from "./middleware/access";
import { getStorageDir } from "./services/storageService";
import { authRouter } from "./routes/authRoutes";
import { projectRouter } from "./routes/projectRoutes";
import { stockRouter } from "./routes/stockRoutes";
import { miscRouter } from "./routes/miscRoutes";
import { attachmentRouter } from "./routes/attachmentRoutes";
import { adminRouter } from "./routes/adminRoutes";
import { featureRouter } from "./routes/featureRoutes";
import { milestoneRouter } from "./routes/milestoneRoutes";
import { templateRouter } from "./routes/templateRoutes";
import { planningRouter } from "./routes/planningRoutes";
import { commentRouter } from "./routes/commentRoutes";
import { errorHandler, notFoundHandler } from "./middleware/validation";
import { log } from "./services/logService";

const DANGEROUS_UPLOAD_EXT = [".html", ".htm", ".svg", ".xml", ".xhtml", ".js", ".mjs", ".css"];

function applySecurityHeaders(app: Express): void {
    app.use((_req: Request, res: Response, next: NextFunction) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Frame-Options", "DENY");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
            "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' ws: wss:; " +
            "object-src 'none'; frame-ancestors 'none'; base-uri 'self'"
        );
        if (config.https) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
        next();
    });
}

function applyCorsAndRateLimit(app: Express): void {
    // CORS : CORS_ORIGIN exact si défini, sinon localhost en dev uniquement, jamais d'origine arbitraire
    app.use(cors({ origin: (origin, cb) => cb(null, isAllowedOrigin(origin)), credentials: true }));
    const max = Number.parseInt(process.env.API_RATE_LIMIT_MAX ?? "300", 10);
    app.use("/api", RateLimit({
        windowMs: 60 * 1000,
        max: Number.isNaN(max) ? 300 : max,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, error: "Trop de requêtes, réessaie plus tard." },
    }));
}

function applyBodyAndSession(app: Express): void {
    app.use(express.json({ limit: "1mb" }));
    app.use(express.urlencoded({ extended: true, limit: "1mb" }));
    app.use(cookieParser());
    // Session PostgreSQL (courte : 15 min, le refresh token prolonge)
    app.use(session({
        store: sessionStore,
        secret: config.sessionSecret,
        resave: false,
        saveUninitialized: false,
        cookie: { maxAge: 15 * 60 * 1000, httpOnly: true, secure: config.https, sameSite: "lax" },
    }));
}

function mountUploads(app: Express): void {
    // Protégé par requireAuth + accès projet + headers anti-XSS (nosniff, CSP sandbox, attachment si exécutable)
    app.use("/uploads", requireAuth, requireUploadAccess(), (req: Request, res: Response, next: NextFunction) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Security-Policy", "default-src 'none'");
        if (DANGEROUS_UPLOAD_EXT.includes(path.extname(req.path).toLowerCase())) {
            res.setHeader("Content-Disposition", "attachment");
        }
        express.static(getStorageDir())(req, res, next);
    });
}

function mountRoutes(app: Express): void {
    app.use("/api/auth", authRouter);
    app.use("/api", featureRouter);
    app.use("/api/projects", projectRouter);
    app.use("/api/stock", stockRouter);
    app.use("/api/attachments", attachmentRouter);
    app.use("/api/admin", adminRouter);
    app.use("/api", milestoneRouter);
    app.use("/api/templates", templateRouter);
    app.use("/api", miscRouter);
    app.use("/api/planning", planningRouter);
    app.use("/api", commentRouter);
}

function mountErrorHandlers(app: Express): void {
    app.get("/health", (_req: Request, res: Response) => {
        res.json({ status: "ok", https: config.https, timestamp: new Date().toISOString() });
    });
    // Erreur métier -> 400 avec message ; sinon 500 générique (pas de fuite d'infos internes)
    app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
        console.error("[ERROR]", err.message);
        log("error", err.message);
        const m = err.message;
        const isClientError = m.startsWith("Assertion failed") || m.includes("introuvable") || m.includes("invalide") || m.includes("Cycle") || m.includes("même projet") || m.includes("Accès refusé") || m.includes("Quota");
        if (isClientError) {
            res.status(400).json({ success: false, error: m });
            return;
        }
        res.status(500).json({ success: false, error: "Erreur interne du serveur" });
    });
    app.use(notFoundHandler);
    app.use(errorHandler);
}

export function buildApp(): Express {
    const app = express();
    app.disable("x-powered-by");
    applySecurityHeaders(app);
    applyCorsAndRateLimit(app);
    applyBodyAndSession(app);
    mountUploads(app);
    mountRoutes(app);
    mountErrorHandlers(app);
    process.on("unhandledRejection", (err: unknown) => {
        log("error", `unhandledRejection: ${err instanceof Error ? err.message : String(err)}`);
    });
    return app;
}

// Serveur HTTP ou HTTPS selon la config
export function createServer(app: Express): http.Server | https.Server {
    if (config.https && config.sslKeyPath !== null && config.sslCertPath !== null) {
        const key = fs.readFileSync(config.sslKeyPath);
        const cert = fs.readFileSync(config.sslCertPath);
        return https.createServer({ key, cert }, app);
    }
    return http.createServer(app);
}
