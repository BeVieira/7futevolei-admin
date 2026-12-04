import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { requireAuth } from "../lib/requireAuth";
import {
  claimDeviceGuests,
  lookupDeviceGuests,
} from "../controllers/guest.controller";

// Convidados do próprio aparelho (pelos códigos guardados no navegador).
export const guestRouter = Router();

/**
 * @openapi
 * /api/guests/lookup:
 *   post:
 *     summary: Convidados deste aparelho (nome, nível, quantas inscrições), pelos códigos guardados
 *     tags: [Guests]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/GuestDeviceTokensInput"
 *     responses:
 *       200:
 *         description: Convidados encontrados (códigos sem convidado não voltam)
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: "#/components/schemas/DeviceGuest"
 *       400:
 *         description: Payload inválido
 */
guestRouter.post("/lookup", asyncHandler(lookupDeviceGuests));

/**
 * @openapi
 * /api/guests/claim:
 *   post:
 *     summary: Junta os convidados deste aparelho à conta logada (inscrições, nível e lado)
 *     description: Inscrições de horários em que a conta já está inscrita ficam no convidado (conflicts).
 *     tags: [Guests]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/GuestDeviceTokensInput"
 *     responses:
 *       200:
 *         description: Resultado da junção
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/MergeResult"
 *       400:
 *         description: Payload inválido
 *       401:
 *         description: Não autenticado
 */
guestRouter.post("/claim", requireAuth, asyncHandler(claimDeviceGuests));
