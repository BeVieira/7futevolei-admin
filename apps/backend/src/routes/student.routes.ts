import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { requireAdmin } from "../lib/requireAuth";
import {
  createGuest,
  listStudents,
  setUserLevel,
} from "../controllers/student.controller";

// Alunos do admin: contas, com o nível de cada um.
export const studentRouter = Router();

/**
 * @openapi
 * /api/students:
 *   get:
 *     summary: Lista as contas (admin classificando nível ou escolhendo quem inscrever)
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         required: false
 *         schema:
 *           type: string
 *         description: Pedaço do nome, ou o e-mail ou celular inteiro. Sem ele, lista todos (até 500), em ordem alfabética.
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
 * /api/students/guest:
 *   post:
 *     summary: Cadastra um convidado (conta sem login, criada só pelo admin)
 *     description: >
 *       Convidado é quem tem acordo com o CT e não usa o sistema. O `name` é um
 *       apelido; a conta não tem credencial, não recebe aviso e não entra na
 *       cobrança.
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/CreateGuestInput"
 *     responses:
 *       201:
 *         description: Convidado criado
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Student"
 *       400:
 *         description: Apelido vazio ou longo demais, lado ou nível inválido
 *       401:
 *         description: Não autenticado
 *       403:
 *         description: Usuário logado não é admin
 */
studentRouter.post("/guest", requireAdmin, asyncHandler(createGuest));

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
 */
studentRouter.put("/users/:id/level", requireAdmin, asyncHandler(setUserLevel));
