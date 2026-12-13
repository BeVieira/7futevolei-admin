import { z } from "zod";
import { levelIdSchema } from "./level.schema";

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
    levelId: levelIdSchema.nullable().default(null),
  })
  .strict();

// Classificar um aluno: o id de um nível, ou `null` pra voltar a "sem nível".
export const setStudentLevelSchema = z.object({
  levelId: levelIdSchema.nullable(),
});
