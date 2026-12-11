import { z } from "zod";
import { CLASS_LEVELS } from "../lib/class-levels";

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;


export const updateClassSessionSchema = z
  .object({
    startTime: z.string().regex(timeRegex, "Expected HH:MM format").optional(),
    endTime: z.string().regex(timeRegex, "Expected HH:MM format").optional(),
    classLevel: z.enum(CLASS_LEVELS).optional(),
    capacity: z.number().int().positive().optional(),
    lockAt: z
      .union([z.string().regex(timeRegex, "Expected HH:MM format"), z.null()])
      .optional(),
  })
  .refine(
    (data) => !data.startTime || !data.endTime || data.startTime < data.endTime,
    {
      message: "startTime must be before endTime",
      path: ["endTime"],
    },
  );


// Aluno se inscrevendo não manda corpo: quem é vem da sessão e o lado vem
// do perfil (`User.preferredSide`).

// Admin inscrevendo um usuário cadastrado (`userId`, entra no lado do perfil
// dele). Não existe inscrição sem conta.
export const adminEnrollSchema = z
  .object({
    userId: z.number().int().positive(),
  })
  .strict();

// Postar o rascunho de um dia: cada horário tem uma turma por quadra
// (`courts`), e cada turma já pode vir com as inscrições que o admin montou
// no rascunho, na ordem em que entram (a ordem decide confirmado × espera e
// a fila FIFO). O limite de inscritos só segura um payload absurdo.
const draftCourtSchema = z.object({
  classLevel: z.enum(CLASS_LEVELS),
  enrollees: z.array(adminEnrollSchema).max(50).default([]),
});

const timeSlotSchema = z.object({
  startTime: z.string().regex(timeRegex, "Expected HH:MM format"),
  courts: z.array(draftCourtSchema).min(1),
});

export const bulkCreateSchema = z.object({
  date: z.coerce.date(),
  timeSlots: z.array(timeSlotSchema).min(1),
  lockAt: z.string().regex(timeRegex, "Expected HH:MM format").optional(),
});

// Admin disparando o aviso "turmas abertas" do dia `date`. `force` confirma
// um segundo disparo no mesmo dia (sem ele, a API recusa com 409).
export const notifyClassesOpenedSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD format"),
  force: z.boolean().default(false),
});
