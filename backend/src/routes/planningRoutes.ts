// Routes Planning global cross-projets (timeline + conflits de stock)
import { Router, Request, Response } from "express";
import { getPlanning } from "../services/planningService";
import { requireAuth } from "../middleware/auth";
import { requireModule } from "../middleware/modules";

export const planningRouter = Router();

planningRouter.use(requireAuth);
planningRouter.use(requireModule("gantt"));

// Jalons des projets actifs accessibles à l'utilisateur + conflits de réservation de stock
planningRouter.get("/", async (req: Request, res: Response) => {
    const user = req.authUser;
    if (user === undefined) { res.status(401).json({ success: false, error: "Non authentifié" }); return; }
    const planning = await getPlanning(user.id, user.role);
    res.json({ success: true, data: planning });
});
