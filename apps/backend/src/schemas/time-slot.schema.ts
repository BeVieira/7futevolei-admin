import { z } from "zod";
import { levelIdSchema } from "./level.schema";
import { MAX_COURTS_PER_TIME_SLOT } from "../lib/time-slot-service";

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Nível de uma turma: obrigatório — a turma é exclusiva daquele nível.
const courtLevelIdSchema = levelIdSchema;

export const updateTimeSlotSchema = z
  .object({
    startTime: z.string().regex(timeRegex, "Expected HH:MM format").optional(),
    endTime: z.string().regex(timeRegex, "Expected HH:MM format").optional(),
    lockAt: z
      .union([z.string().regex(timeRegex, "Expected HH:MM format"), z.null()])
      .optional(),
  })
  .refine(
    data => !data.startTime || !data.endTime || data.startTime < data.endTime,
    {
      message: "startTime must be before endTime",
      path: ["endTime"],
    },
  );

// Inscrição do próprio aluno: sem corpo, ou com o nível da turma escolhida.
export const selfEnrollSchema = z
  .object({ courtLevelId: levelIdSchema.optional() })
  .strict();

export const addCourtSchema = z.object({
  levelId: courtLevelIdSchema,
});

// Nível (só com a turma vazia de confirmados — ver `updateCourt`) e/ou
// capacidade.
export const updateCourtSchema = z
  .object({
    levelId: courtLevelIdSchema.optional(),
    capacity: z.number().int().positive().max(20).optional(),
  })
  .strict()
  .refine(data => data.levelId !== undefined || data.capacity !== undefined, {
    message: "Informe o nível ou a capacidade",
  });

// Aluno se inscrevendo não manda corpo: quem é vem da sessão e o lado vem
// do perfil (`User.preferredSide`).

// Admin inscrevendo: sempre um usuário cadastrado (`userId`, entra no lado
// do perfil dele).
export const adminEnrollSchema = z
  .object({ userId: z.number().int().positive() })
  .strict();

// Inscrição avulsa do admin: como `adminEnrollSchema`, mais a turma (nível)
// que ele escolheu pra quem tem mais de uma opção. Sem ela, vale a turma do
// próprio nível da pessoa.
export const adminSingleEnrollSchema = z
  .object({
    userId: z.number().int().positive(),
    courtLevelId: levelIdSchema.optional(),
  })
  .strict();

// Postar o rascunho de um dia: cada horário tem suas turmas (cada uma de um
// nível) e as inscrições que o admin montou no rascunho, na ordem em que entram (a
// ordem decide confirmado × espera e a fila FIFO). O limite de inscritos só
// segura um payload absurdo.
const draftTimeSlotSchema = z.object({
  startTime: z.string().regex(timeRegex, "Expected HH:MM format"),
  courts: z
    .array(z.object({ levelId: courtLevelIdSchema }))
    .min(1)
    .max(MAX_COURTS_PER_TIME_SLOT),
  enrollees: z.array(adminEnrollSchema).max(200).default([]),
});

export const bulkCreateSchema = z.object({
  date: z.coerce.date(),
  timeSlots: z
    .array(draftTimeSlotSchema)
    .min(1)
    .refine(
      slots => new Set(slots.map(s => s.startTime)).size === slots.length,
      { message: "Horário repetido no rascunho" },
    ),
  lockAt: z.string().regex(timeRegex, "Expected HH:MM format").optional(),
});

// Admin disparando o aviso "turmas abertas" do dia `date`. `force` confirma
// um segundo disparo no mesmo dia (sem ele, a API recusa com 409).
export const notifyClassesOpenedSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD format"),
  force: z.boolean().default(false),
});
