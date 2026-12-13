import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { listLevels } from "../controllers/level.controller";

export const levelRouter = Router();

/**
 * @openapi
 * /api/levels:
 *   get:
 *     summary: Lista os níveis de aula ativos, do mais fraco pro mais forte
 *     tags: [Levels]
 *     responses:
 *       200:
 *         description: Níveis na ordem de `position`
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: "#/components/schemas/Level"
 */
levelRouter.get("/", asyncHandler(listLevels));
