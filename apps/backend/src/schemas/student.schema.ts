import { z } from "zod";
import { CLASS_LEVELS } from "../lib/class-levels";

// Lista de alunos do admin (contas). `search` filtra por pedaço do nome,
// ou pelo e-mail ou celular inteiro.
export const listStudentsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
});

// Cadastro de convidado pelo admin: só um apelido e o lado em que joga; o
// nível pode vir já ou ser dado depois (na aba Alunos ou no horário).
export const createGuestSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    side: z.enum(["LEFT", "RIGHT"]),
    level: z.enum(CLASS_LEVELS).nullable().default(null),
  })
  .strict();

// Classificar um aluno: um dos três níveis, ou `null` pra voltar a "sem
// nível".
export const setStudentLevelSchema = z.object({
  level: z.enum(CLASS_LEVELS).nullable(),
});
