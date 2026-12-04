import { z } from "zod";
import { CLASS_LEVELS } from "../lib/class-levels";

// Lista de alunos do admin (contas + convidados). `search` filtra por pedaço
// do nome (ou e-mail inteiro, pra conta).
export const listStudentsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
});

// Classificar um aluno: um dos três níveis, ou `null` pra voltar a "sem
// nível".
export const setStudentLevelSchema = z.object({
  level: z.enum(CLASS_LEVELS).nullable(),
});

// Admin juntando um convidado duplicado em outra pessoa (conta ou outro
// convidado).
export const mergeGuestSchema = z.object({
  guestId: z.number().int().positive(),
  into: z.union([
    z.object({ userId: z.number().int().positive() }).strict(),
    z.object({ guestId: z.number().int().positive() }).strict(),
  ]),
});
