// Routes Drive projet - dossiers, fichiers, quota
import { Router, Request, Response } from "express";
import multer from "multer";
import {
    saveAttachment, listAttachments, readAttachmentFile, deleteAttachment,
    createFolder, updateAttachment, getProjectUsage, readTextContent, writeTextContent,
} from "../services/attachmentService";
import { requireAuth, requireRole } from "../middleware/auth";
import { requireProjectParam, requireOwnedResourceAccess } from "../middleware/access";
import { requireModule } from "../middleware/modules";
import { validateBody } from "../middleware/validation";
import { folderCreateSchema, attachmentUpdateSchema, attachmentContentSchema } from "../types/schemas";
import { getLockInfo, acquireLock, releaseLock, assertCanWrite } from "../services/lockService";
import { config } from "../config";

export const attachmentRouter = Router();

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxUploadSize, files: 1 },
});

attachmentRouter.use(requireAuth);
attachmentRouter.use(requireModule("drive"));
attachmentRouter.use("/project/:projectId", requireProjectParam("projectId")); // anti-IDOR
// NB: use() matche par préfixe — on ne monte PAS "/:id" ici (ça attraperait "/project/xxx" avec id="project").
// Les routes /:id (PATCH/DELETE) prennent le middleware individuellement, /content /download /:id/lock ici :
attachmentRouter.use(["/content/:id", "/download/:id", "/:id/lock"], requireOwnedResourceAccess("attachment"));

// Upload d'un fichier (multipart) dans le drive, optionnellement dans un dossier
attachmentRouter.post(
    "/project/:projectId",
    requireRole("EDITOR"),
    upload.single("file"),
    async (req: Request, res: Response) => {
        const projectId = req.params.projectId ?? "";
        const user = req.authUser;
        const file = req.file;
        if (user === undefined || file === undefined) {
            res.status(400).json({ success: false, error: "Fichier ou utilisateur manquant" });
            return;
        }
        const parentRaw = req.body.parentId as string | undefined;
        const parentId = parentRaw !== undefined && parentRaw !== "" && parentRaw !== "root" ? parentRaw : null;
        try {
            const result = await saveAttachment(
                projectId, user.id, file.originalname, file.buffer, file.mimetype, parentId
            );
            res.status(201).json({ success: true, data: result });
        } catch (e) {
            res.status(400).json({ success: false, error: (e as Error).message });
        }
    }
);

// Création d'un dossier
attachmentRouter.post(
    "/project/:projectId/folder",
    requireRole("EDITOR"),
    validateBody(folderCreateSchema),
    async (req: Request, res: Response) => {
        const projectId = req.params.projectId ?? "";
        const user = requireAuthUser(req, res);
        if (user === null) return;
        const body = req.body as { name: string; parentId?: string | null };
        try {
            const folder = await createFolder(projectId, user.id, body.name, body.parentId ?? null);
            res.status(201).json({ success: true, data: folder });
        } catch (e) {
            res.status(400).json({ success: false, error: (e as Error).message });
        }
    }
);

// Liste du drive (dossiers + fichiers, triés dossiers d'abord)
attachmentRouter.get("/project/:projectId", async (req: Request, res: Response) => {
    const projectId = req.params.projectId ?? "";
    const atts = await listAttachments(projectId);
    res.json({ success: true, data: atts });
});

// Usage disque + quota du projet
attachmentRouter.get("/project/:projectId/usage", async (req: Request, res: Response) => {
    const projectId = req.params.projectId ?? "";
    const usage = await getProjectUsage(projectId);
    res.json({ success: true, data: usage });
});

// Renommer / déplacer un élément
attachmentRouter.patch("/:id", requireOwnedResourceAccess("attachment"), requireRole("EDITOR"), validateBody(attachmentUpdateSchema), async (req: Request, res: Response) => {
    const id = req.params.id ?? "";
    const user = requireAuthUser(req, res);
    if (user === null) return;
    const body = req.body as { fileName?: string; parentId?: string | null };
    try {
        const updated = await updateAttachment(id, user.id, {
            fileName: body.fileName,
            parentId: body.parentId === undefined ? undefined : (body.parentId === null ? null : body.parentId),
        });
        res.json({ success: true, data: updated });
    } catch (e) {
        res.status(400).json({ success: false, error: (e as Error).message });
    }
});

// Lecture du contenu texte d'un fichier éditable (.md, .txt, .fountain, ...)
attachmentRouter.get("/content/:id", async (req: Request, res: Response) => {
    try {
        const r = await readTextContent(req.params.id ?? "");
        if (r === null) {
            res.status(404).json({ success: false, error: "Contenu texte introuvable" });
            return;
        }
        res.json({ success: true, data: r });
    } catch (e) {
        res.status(400).json({ success: false, error: (e as Error).message });
    }
});

// Écriture du contenu texte (quota vérifié si le fichier grossit, verrou d'édition vérifié)
attachmentRouter.put("/content/:id", requireRole("EDITOR"), validateBody(attachmentContentSchema), async (req: Request, res: Response) => {
    const user = requireAuthUser(req, res);
    if (user === null) return;
    try {
        await assertCanWrite(req.params.id ?? "", user.id, user.role === "ADMIN");
        const updated = await writeTextContent(req.params.id ?? "", user.id, (req.body as { content: string }).content);
        res.json({ success: true, data: updated });
    } catch (e) {
        res.status(400).json({ success: false, error: (e as Error).message });
    }
});

// --- Verrou d'édition simultanée ---
attachmentRouter.get("/:id/lock", async (req: Request, res: Response) => {
    try {
        res.json({ success: true, data: await getLockInfo(req.params.id ?? "") });
    } catch (e) {
        res.status(400).json({ success: false, error: (e as Error).message });
    }
});

// Acquiert ou renouvelle le verrou (heartbeat)
attachmentRouter.post("/:id/lock", requireRole("EDITOR"), async (req: Request, res: Response) => {
    const user = requireAuthUser(req, res);
    if (user === null) return;
    try {
        const lock = await acquireLock(req.params.id ?? "", user.id, user.name);
        res.json({ success: true, data: lock });
    } catch (e) {
        res.status(409).json({ success: false, error: (e as Error).message });
    }
});

// Libère le verrou (propriétaire ou ADMIN)
attachmentRouter.delete("/:id/lock", async (req: Request, res: Response) => {
    const user = requireAuthUser(req, res);
    if (user === null) return;
    try {
        const lock = await releaseLock(req.params.id ?? "", user.id, user.role === "ADMIN");
        res.json({ success: true, data: lock });
    } catch (e) {
        res.status(409).json({ success: false, error: (e as Error).message });
    }
});

attachmentRouter.get("/download/:id", async (req: Request, res: Response) => {
    try {
        const id = req.params.id ?? "";
        const file = await readAttachmentFile(id); // déchiffre si le projet est chiffré
        if (file === null) {
            res.status(404).json({ success: false, error: "Fichier non trouvé" });
            return;
        }
        res.setHeader("Content-Type", file.mimeType !== "" ? file.mimeType : "application/octet-stream");
        res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(file.fileName)}"`);
        res.send(file.data);
    } catch (e) {
        res.status(400).json({ success: false, error: (e as Error).message });
    }
});

attachmentRouter.delete("/:id", requireOwnedResourceAccess("attachment"), requireRole("EDITOR"), async (req: Request, res: Response) => {
    const id = req.params.id ?? "";
    const user = requireAuthUser(req, res);
    if (user === null) return;
    await deleteAttachment(id, user.id);
    res.json({ success: true, data: { message: "Élément supprimé" } });
});

function requireAuthUser(req: Request, res: Response) {
    const user = req.authUser;
    if (user === undefined) {
        res.status(401).json({ success: false, error: "Non authentifié" });
        return null;
    }
    return user;
}
