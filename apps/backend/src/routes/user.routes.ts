import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { requireAdmin, requireAuth } from "../lib/requireAuth";
import { uploadAvatarFile } from "../lib/upload";
import {
  removeMyPhoto,
  resetUserPassword,
  searchUsers,
  setMyPhoto,
  updateMyProfile,
} from "../controllers/user.controller";

export const userRouter = Router();

/**
 * @openapi
 * /api/users:
 *   get:
 *     summary: Busca contas por celular + senha por nome ou celular completo (aba Senhas do admin)
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         required: false
 *         schema:
 *           type: string
 *         description: Pedaço do nome ou o celular inteiro (sem diferenciar maiúsculas; o banco só guarda o hash do celular, então pedaço de número não acha). Só contas com senha. Vazio lista as primeiras em ordem alfabética.
 *     responses:
 *       200:
 *         description: Até 20 usuários, em ordem alfabética
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: "#/components/schemas/UserSearchResult"
 *       400:
 *         description: Parâmetro inválido
 *       401:
 *         description: Não autenticado
 *       403:
 *         description: Usuário logado não é admin
 */
userRouter.get("/", requireAdmin, asyncHandler(searchUsers));

/**
 * @openapi
 * /api/users/{id}/reset-password:
 *   post:
 *     summary: Redefine a senha de um aluno (cadastrado por celular) e devolve uma senha provisória
 *     description: >
 *       A senha provisória só aparece nesta resposta. O aluno é marcado pra
 *       trocá-la (`mustChangePassword`) e todas as sessões dele caem.
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Senha redefinida
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 temporaryPassword:
 *                   type: string
 *               required: [temporaryPassword]
 *       400:
 *         description: Id inválido
 *       401:
 *         description: Não autenticado
 *       403:
 *         description: Usuário logado não é admin
 *       404:
 *         description: Usuário não encontrado
 *       409:
 *         description: Conta Google, sem senha
 */
userRouter.post(
  "/:id/reset-password",
  requireAdmin,
  asyncHandler(resetUserPassword),
);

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

/**
 * @openapi
 * /api/users/me/photo:
 *   put:
 *     summary: Sobe a foto de perfil do usuário logado
 *     description: >
 *       JPG, PNG ou WebP, até 2 MB. Substitui a foto anterior (inclusive a do
 *       Google) e passa a valer sobre ela nos próximos logins.
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [file]
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Perfil atualizado
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/UserProfile"
 *       400:
 *         description: Sem arquivo, formato inválido ou maior que 2 MB
 *       401:
 *         description: Não autenticado
 *   delete:
 *     summary: Remove a foto de perfil enviada pelo usuário logado
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Perfil atualizado, sem foto
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/UserProfile"
 *       401:
 *         description: Não autenticado
 */
userRouter.put("/me/photo", requireAuth, uploadAvatarFile, asyncHandler(setMyPhoto));
userRouter.delete("/me/photo", requireAuth, asyncHandler(removeMyPhoto));
