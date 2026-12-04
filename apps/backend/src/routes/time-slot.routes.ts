import { Router } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler } from "../lib/asyncHandler";
import { requireAdmin, requireAuth } from "../lib/requireAuth";
import { uploadReceiptFile } from "../lib/upload";
import {
  addCourtHandler,
  adminCreateEnrollment,
  cancelGuestEnrollment,
  cancelMyEnrollment,
  createEnrollment,
  createGuestEnrollment,
  createTimeSlotsBulk,
  deleteCourtHandler,
  deleteTimeSlotHandler,
  getNextAvailableDate,
  getOpeningNotificationToday,
  getTimeSlotAdminDetail,
  getTimeSlotById,
  listTimeSlotDatesByMonth,
  listTimeSlots,
  notifyOpening,
  removeEnrollment,
  updateCourtHandler,
  updateTimeSlotHandler,
} from "../controllers/time-slot.controller";
import {
  reviewReceipt,
  submitReceipt,
} from "../controllers/receipt.controller";

// Horários (onde o aluno se inscreve) e as turmas de cada um. Ver
// DOMAIN_RULES.md, "Inscrição por horário".
export const timeSlotRouter = Router();

// Inscrição e cancelamento de convidado são públicos (sem conta) — sem
// limite, um loop enchia os horários de nomes falsos. Folgado de propósito:
// o limite é por IP e a turma inteira pode estar no mesmo Wi-Fi da arena.
// Depende do `trust proxy` certo em src/index.ts.
const guestEnrollmentRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas tentativas. Tente novamente mais tarde." },
});

/**
 * @openapi
 * /api/time-slots/bulk:
 *   post:
 *     summary: Posta o rascunho de um dia (horários, turmas e inscrições prévias), tudo ou nada
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/BulkCreateInput"
 *     responses:
 *       201:
 *         description: Horários criados
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: "#/components/schemas/TimeSlotSummary"
 *       400:
 *         description: Payload inválido (inclusive horário repetido no rascunho)
 *       401:
 *         description: Não autenticado
 *       403:
 *         description: Usuário logado não é admin
 *       404:
 *         description: Um dos usuários/convidados inscritos não existe (nada é criado)
 *       409:
 *         description: Horário já existe no dia, aluno sem lado no perfil ou a mesma pessoa duas vezes num horário (nada é criado)
 */
timeSlotRouter.post("/bulk", requireAdmin, asyncHandler(createTimeSlotsBulk));

/**
 * @openapi
 * /api/time-slots:
 *   get:
 *     summary: Lista os horários de uma data, com as turmas (nível + nomes) e quem aguarda nível
 *     tags: [TimeSlots]
 *     parameters:
 *       - in: query
 *         name: date
 *         required: true
 *         schema:
 *           type: string
 *           example: "2026-11-20"
 *     responses:
 *       200:
 *         description: Horários do dia, em ordem de início
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: "#/components/schemas/TimeSlotSummary"
 *       400:
 *         description: Parâmetro date ausente ou fora do formato YYYY-MM-DD
 */
timeSlotRouter.get("/", asyncHandler(listTimeSlots));

/**
 * @openapi
 * /api/time-slots/dates:
 *   get:
 *     summary: Datas de um mês que têm pelo menos um horário (pontinhos do calendário)
 *     tags: [TimeSlots]
 *     parameters:
 *       - in: query
 *         name: month
 *         required: true
 *         schema:
 *           type: string
 *           example: "2026-11"
 *     responses:
 *       200:
 *         description: Datas no formato YYYY-MM-DD
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 dates:
 *                   type: array
 *                   items:
 *                     type: string
 *       400:
 *         description: Parâmetro month ausente ou fora do formato YYYY-MM
 */
timeSlotRouter.get("/dates", asyncHandler(listTimeSlotDatesByMonth));

/**
 * @openapi
 * /api/time-slots/next-available-date:
 *   get:
 *     summary: Hoje, se ainda há horário por terminar; senão o próximo dia com horário (ou hoje, se não há nenhum)
 *     tags: [TimeSlots]
 *     responses:
 *       200:
 *         description: Data no formato YYYY-MM-DD
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 date:
 *                   type: string
 */
timeSlotRouter.get("/next-available-date", asyncHandler(getNextAvailableDate));

/**
 * @openapi
 * /api/time-slots/opening-notification:
 *   get:
 *     summary: Último aviso de "turmas abertas" disparado hoje (horário de Brasília)
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: O último aviso de hoje, ou null
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 lastSentToday:
 *                   nullable: true
 *                   allOf:
 *                     - $ref: "#/components/schemas/ClassOpeningNotification"
 *       401:
 *         description: Não autenticado
 *       403:
 *         description: Usuário logado não é admin
 *   post:
 *     summary: Avisa todos os aparelhos com push ativo que as inscrições de um dia estão abertas
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [date]
 *             properties:
 *               date:
 *                 type: string
 *                 example: "2026-11-20"
 *               force:
 *                 type: boolean
 *                 description: Confirma um segundo disparo no mesmo dia
 *     responses:
 *       200:
 *         description: Aviso enviado
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ClassOpeningNotification"
 *       400:
 *         description: Payload inválido
 *       409:
 *         description: Já houve aviso hoje e `force` não veio (a resposta traz `lastSentToday`)
 *       422:
 *         description: O dia não tem horário por acontecer
 *       503:
 *         description: Push não configurado no servidor
 */
timeSlotRouter.get(
  "/opening-notification",
  requireAdmin,
  asyncHandler(getOpeningNotificationToday),
);
timeSlotRouter.post(
  "/opening-notification",
  requireAdmin,
  asyncHandler(notifyOpening),
);

/**
 * @openapi
 * /api/courts/{courtId}:
 *   patch:
 *     summary: Muda o nível (só com a turma vazia) e/ou a capacidade de uma turma (reencaixa a espera daquele nível)
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: courtId
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/UpdateCourtInput"
 *     responses:
 *       200:
 *         description: Turma atualizada
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Court"
 *       400:
 *         description: Payload inválido
 *       404:
 *         description: Turma não encontrada
 *       409:
 *         description: Mudança de nível com alguém confirmado na turma
 *   delete:
 *     summary: Remove uma turma (quem estava nela vai pra outra turma do nível com vaga, ou pra espera)
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: courtId
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Removida
 *       404:
 *         description: Turma não encontrada
 *       409:
 *         description: É a última turma do horário (exclua o horário)
 */
export const courtRouter = Router();
courtRouter.patch("/:courtId", requireAdmin, asyncHandler(updateCourtHandler));
courtRouter.delete("/:courtId", requireAdmin, asyncHandler(deleteCourtHandler));

/**
 * @openapi
 * /api/time-slots/{id}:
 *   get:
 *     summary: Detalhe público de um horário (nome e lado de cada inscrito)
 *     tags: [TimeSlots]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Horário com confirmados e lista de espera
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/TimeSlotDetail"
 *       404:
 *         description: Horário não encontrado
 *   patch:
 *     summary: Muda início/fim/trava do horário
 *     tags: [TimeSlots]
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
 *             $ref: "#/components/schemas/UpdateTimeSlotInput"
 *     responses:
 *       200:
 *         description: Horário atualizado
 *       400:
 *         description: Payload inválido
 *       404:
 *         description: Horário não encontrado
 *       409:
 *         description: Já existe outro horário com esse início no dia
 *   delete:
 *     summary: Exclui o horário (turmas e inscrições juntas) e avisa os inscritos
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Excluído
 *       404:
 *         description: Horário não encontrado
 */
timeSlotRouter.get("/:id", asyncHandler(getTimeSlotById));
timeSlotRouter.patch("/:id", requireAdmin, asyncHandler(updateTimeSlotHandler));
timeSlotRouter.delete(
  "/:id",
  requireAdmin,
  asyncHandler(deleteTimeSlotHandler),
);

/**
 * @openapi
 * /api/time-slots/{id}/admin:
 *   get:
 *     summary: Detalhe do horário na visão do admin (quem é convidado, nível, turma, aguardando nível e comprovante)
 *     tags: [TimeSlots]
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
 *         description: Horário com confirmados e lista de espera
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/AdminTimeSlotDetail"
 *       401:
 *         description: Não autenticado
 *       403:
 *         description: Usuário logado não é admin
 *       404:
 *         description: Horário não encontrado
 */
timeSlotRouter.get(
  "/:id/admin",
  requireAdmin,
  asyncHandler(getTimeSlotAdminDetail),
);

/**
 * @openapi
 * /api/time-slots/{id}/courts:
 *   post:
 *     summary: Acrescenta uma turma ao horário (promove da espera do nível dela)
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               classLevel:
 *                 type: string
 *                 enum: [Iniciante, Intermediário, Avançado]
 *     responses:
 *       201:
 *         description: Turma criada
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Court"
 *       404:
 *         description: Horário não encontrado
 *       409:
 *         description: O horário já tem o máximo de turmas
 */
timeSlotRouter.post("/:id/courts", requireAdmin, asyncHandler(addCourtHandler));

/**
 * @openapi
 * /api/time-slots/{id}/enrollments:
 *   post:
 *     summary: Inscreve o usuário logado no horário, no lado do perfil
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       201:
 *         description: Inscrito (confirmado ou na lista de espera)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/EnrollmentResult"
 *       401:
 *         description: Não autenticado
 *       404:
 *         description: Horário não encontrado
 *       409:
 *         description: Já inscrito, sem lado no perfil, ou o horário não tem turma do nível do aluno
 */
timeSlotRouter.post(
  "/:id/enrollments",
  requireAuth,
  asyncHandler(createEnrollment),
);

/**
 * @openapi
 * /api/time-slots/{id}/enrollments/admin:
 *   post:
 *     summary: Admin inscreve um usuário cadastrado ou um convidado (existente ou novo) — qualquer nível
 *     tags: [TimeSlots]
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
 *             $ref: "#/components/schemas/AdminEnrollInput"
 *     responses:
 *       201:
 *         description: Inscrito
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/EnrollmentResult"
 *       400:
 *         description: Payload inválido
 *       404:
 *         description: Horário, usuário ou convidado não encontrado
 *       409:
 *         description: Já inscrito ou usuário sem lado no perfil
 */
timeSlotRouter.post(
  "/:id/enrollments/admin",
  requireAdmin,
  asyncHandler(adminCreateEnrollment),
);

/**
 * @openapi
 * /api/time-slots/{id}/enrollments/guest:
 *   post:
 *     summary: Convidado sem conta se inscreve (nome + lado; o código do aparelho, se já tiver)
 *     description: Público, com limite por IP. Devolve `cancelToken`, o código do aparelho — o mesmo que veio, ou um novo.
 *     tags: [TimeSlots]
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
 *             $ref: "#/components/schemas/GuestEnrollInput"
 *     responses:
 *       201:
 *         description: Inscrito
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: "#/components/schemas/EnrollmentResult"
 *                 - type: object
 *                   properties:
 *                     cancelToken:
 *                       type: string
 *       400:
 *         description: Payload inválido
 *       404:
 *         description: Horário não encontrado
 *       409:
 *         description: Este convidado já está no horário, ou o horário não tem turma do nível dele
 *       429:
 *         description: Muitas tentativas deste IP
 */
timeSlotRouter.post(
  "/:id/enrollments/guest",
  guestEnrollmentRateLimit,
  asyncHandler(createGuestEnrollment),
);

/**
 * @openapi
 * /api/time-slots/{id}/enrollments/guest/cancel:
 *   post:
 *     summary: Convidado sem conta cancela a própria vaga com o código do aparelho
 *     tags: [TimeSlots]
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
 *             type: object
 *             required: [cancelToken]
 *             properties:
 *               cancelToken:
 *                 type: string
 *     responses:
 *       200:
 *         description: Cancelado
 *       404:
 *         description: Código sem inscrição neste horário
 *       409:
 *         description: Lista trancada
 *       429:
 *         description: Muitas tentativas deste IP
 */
timeSlotRouter.post(
  "/:id/enrollments/guest/cancel",
  guestEnrollmentRateLimit,
  asyncHandler(cancelGuestEnrollment),
);

/**
 * @openapi
 * /api/time-slots/{id}/enrollments/cancel:
 *   post:
 *     summary: Usuário logado cancela a própria inscrição no horário
 *     tags: [TimeSlots]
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
 *         description: Cancelado (o próximo da espera daquele lado é promovido)
 *       401:
 *         description: Não autenticado
 *       404:
 *         description: Não inscrito neste horário
 *       409:
 *         description: Lista trancada
 */
timeSlotRouter.post(
  "/:id/enrollments/cancel",
  requireAuth,
  asyncHandler(cancelMyEnrollment),
);

/**
 * @openapi
 * /api/time-slots/{id}/enrollments/{enrollmentId}:
 *   delete:
 *     summary: Admin remove uma inscrição (mesmo com a lista trancada)
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *       - in: path
 *         name: enrollmentId
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Removida (o próximo da espera daquele lado é promovido)
 *       404:
 *         description: Inscrição não encontrada neste horário
 */
timeSlotRouter.delete(
  "/:id/enrollments/:enrollmentId",
  requireAdmin,
  asyncHandler(removeEnrollment),
);

/**
 * @openapi
 * /api/time-slots/{id}/enrollments/{enrollmentId}/receipt:
 *   post:
 *     summary: Envia (ou reenvia) o comprovante de pagamento de uma inscrição do usuário logado
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *       - in: path
 *         name: enrollmentId
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       201:
 *         description: Comprovante salvo (status volta pra PENDING em caso de reenvio)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Receipt"
 *       400:
 *         description: Arquivo ausente, tipo inválido ou maior que 5MB
 *       401:
 *         description: Não autenticado
 *       404:
 *         description: Inscrição não encontrada neste horário, ou não pertence ao usuário logado
 *   patch:
 *     summary: Aprova ou nega o comprovante de pagamento de uma inscrição
 *     tags: [TimeSlots]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *       - in: path
 *         name: enrollmentId
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/ReviewReceiptInput"
 *     responses:
 *       200:
 *         description: Comprovante atualizado
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Receipt"
 *       400:
 *         description: Payload inválido (adminComment é obrigatório ao negar)
 *       401:
 *         description: Não autenticado
 *       403:
 *         description: Usuário logado não é admin
 *       404:
 *         description: Comprovante não encontrado
 */
timeSlotRouter.post(
  "/:id/enrollments/:enrollmentId/receipt",
  requireAuth,
  uploadReceiptFile,
  asyncHandler(submitReceipt),
);
timeSlotRouter.patch(
  "/:id/enrollments/:enrollmentId/receipt",
  requireAdmin,
  asyncHandler(reviewReceipt),
);
