import { z } from "zod";
import { CLASS_LEVELS } from "../lib/class-levels";

// Lista de alunos do admin (contas). `search` filtra por pedaço do nome,
// ou pelo e-mail ou celular inteiro.
export const listStudentsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
});

// Classificar um aluno: um dos três níveis, ou `null` pra voltar a "sem
// nível".
export const setStudentLevelSchema = z.object({
  level: z.enum(CLASS_LEVELS).nullable(),
});
