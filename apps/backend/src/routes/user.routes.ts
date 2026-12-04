import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { requireAuth } from "../lib/requireAuth";
import { updateMyProfile } from "../controllers/user.controller";

export const userRouter = Router();

/**
 * @openapi
 * /api/users/me:
 *   patch:
 *     summary: Atualiza o nome exibido e/ou o lado preferido do usuário logado
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/UpdateMyProfileInput"
 *     responses:
 *       200:
 *         description: Perfil atualizado
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/UserProfile"
 *       400:
 *         description: Nenhum campo enviado, nome vazio/com mais de 100 caracteres ou lado inválido
 *       401:
 *         description: Não autenticado
 */
userRouter.patch("/me", requireAuth, asyncHandler(updateMyProfile));
