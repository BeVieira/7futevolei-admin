import { z } from "zod";
import { CLASS_LEVELS } from "../lib/class-levels";
import { MAX_COURTS_PER_TIME_SLOT } from "../lib/time-slot-service";

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Nível de uma turma: obrigatório — a turma é exclusiva daquele nível.
const courtLevelSchema = z.enum(CLASS_LEVELS);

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

export const addCourtSchema = z.object({
  classLevel: courtLevelSchema,
});

// Nível (só com a turma vazia de confirmados — ver `updateCourt`) e/ou
// capacidade.
export const updateCourtSchema = z
  .object({
    classLevel: courtLevelSchema.optional(),
    capacity: z.number().int().positive().max(20).optional(),
  })
  .strict()
  .refine(
    data => data.classLevel !== undefined || data.capacity !== undefined,
    { message: "Informe o nível ou a capacidade" },
  );

// Aluno se inscrevendo não manda corpo: quem é vem da sessão e o lado vem
// do perfil (`User.preferredSide`).

// Admin inscrevendo: sempre um usuário cadastrado (`userId`, entra no lado
// do perfil dele).
export const adminEnrollSchema = z
  .object({ userId: z.number().int().positive() })
  .strict();

// Postar o rascunho de um dia: cada horário tem suas turmas (cada uma de um
// nível) e as inscrições que o admin montou no rascunho, na ordem em que entram (a
// ordem decide confirmado × espera e a fila FIFO). O limite de inscritos só
// segura um payload absurdo.
const draftTimeSlotSchema = z.object({
  startTime: z.string().regex(timeRegex, "Expected HH:MM format"),
  courts: z
    .array(z.object({ classLevel: courtLevelSchema }))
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
