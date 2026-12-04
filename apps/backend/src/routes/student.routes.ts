import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { requireAdmin } from "../lib/requireAuth";
import {
  listStudents,
  mergeGuestHandler,
  setGuestLevel,
  setUserLevel,
} from "../controllers/student.controller";

// Alunos do admin: contas e convidados persistentes, com o nível de cada um.
export const studentRouter = Router();

/**
 * @openapi
 * /api/students:
 *   get:
 *     summary: Lista contas e convidados (admin classificando nível ou escolhendo quem inscrever)
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         required: false
 *         schema:
 *           type: string
 *         description: Pedaço do nome, ou o e-mail inteiro de uma conta. Sem ele, lista todos (até 500), em ordem alfabética.
 *     responses:
 *       200:
 *         description: Alunos em ordem alfabética
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: "#/components/schemas/Student"
 *       400:
 *         description: Parâmetro inválido
 *       401:
 *         description: Não autenticado
 *       403:
 *         description: Usuário logado não é admin
 */
studentRouter.get("/", requireAdmin, asyncHandler(listStudents));

/**
 * @openapi
 * /api/students/users/{id}/level:
 *   put:
 *     summary: Define (ou limpa) o nível de uma conta
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/SetLevelInput"
 *     responses:
 *       200:
 *         description: Nível salvo
 *       400:
 *         description: Nível inválido
 *       404:
 *         description: Conta não encontrada
 * /api/students/guests/{id}/level:
 *   put:
 *     summary: Define (ou limpa) o nível de um convidado
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/SetLevelInput"
 *     responses:
 *       200:
 *         description: Nível salvo
 *       400:
 *         description: Nível inválido
 *       404:
 *         description: Convidado não encontrado
 */
studentRouter.put("/users/:id/level", requireAdmin, asyncHandler(setUserLevel));
studentRouter.put(
  "/guests/:id/level",
  requireAdmin,
  asyncHandler(setGuestLevel),
);

/**
 * @openapi
 * /api/students/merge:
 *   post:
 *     summary: Junta um convidado duplicado numa conta ou em outro convidado (inscrições, nível e lado)
 *     description: Inscrições de horários em que o destino já está ficam no convidado (conflicts); sem sobras, o convidado é apagado.
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/MergeGuestInput"
 *     responses:
 *       200:
 *         description: Resultado da junção
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/MergeResult"
 *       400:
 *         description: Payload inválido
 *       409:
 *         description: Convidado/destino não encontrado, ou o mesmo convidado nos dois lados
 */
studentRouter.post("/merge", requireAdmin, asyncHandler(mergeGuestHandler));
