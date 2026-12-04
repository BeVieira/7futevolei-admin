import { z } from "zod";
import { CLASS_LEVELS } from "../lib/class-levels";
import { MAX_COURTS_PER_TIME_SLOT } from "../lib/time-slot-service";

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

const sideSchema = z.enum(["LEFT", "RIGHT"]);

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

// Admin inscrevendo: um usuário cadastrado (`userId`, entra no lado do
// perfil dele), um convidado que já existe (`guestId`, no lado dele ou no
// `side` informado) ou um convidado novo pelo nome (`guestName` + `side`).
// `.strict()` faz o payload com campos de dois ramos falhar (sem ele, o
// primeiro ramo aceitaria e descartaria o resto em silêncio).
export const adminEnrollSchema = z.union([
  z.object({ userId: z.number().int().positive() }).strict(),
  z
    .object({
      guestId: z.number().int().positive(),
      side: sideSchema.optional(),
    })
    .strict(),
  z
    .object({
      side: sideSchema,
      guestName: z.string().trim().min(1).max(100),
      // Convidado novo já com nível, se o admin souber; sem ele, a inscrição
      // fica "aguardando nível".
      level: z.enum(CLASS_LEVELS).nullable().optional(),
    })
    .strict(),
]);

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

// Código do aparelho do convidado sem conta (ver `createGuestDeviceToken`).
const guestDeviceTokenSchema = z.string().min(1).max(100);

// Convidado se inscrevendo sozinho, sem conta: nome digitado e o lado. Se o
// aparelho já tem um código de convidado, manda junto — é assim que o
// backend reconhece a mesma pessoa (e o nível que o admin deu a ela).
export const guestEnrollSchema = z
  .object({
    side: sideSchema,
    guestName: z.string().trim().min(1).max(100),
    deviceToken: guestDeviceTokenSchema.optional(),
  })
  .strict();

export const guestCancelSchema = z.object({
  cancelToken: guestDeviceTokenSchema,
});

// O aparelho pergunta pelas inscrições dos códigos que guardou; o limite só
// segura um payload absurdo (o front guarda bem menos que isso).
export const guestLookupSchema = z.object({
  cancelTokens: z.array(guestDeviceTokenSchema).max(100),
});

// Admin disparando o aviso "turmas abertas" do dia `date`. `force` confirma
// um segundo disparo no mesmo dia (sem ele, a API recusa com 409).
export const notifyClassesOpenedSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD format"),
  force: z.boolean().default(false),
});
