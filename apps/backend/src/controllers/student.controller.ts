import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { hashEmail } from "../lib/email-crypto";
import { GuestMergeError, mergeGuest } from "../lib/guest-merge-service";
import {
  inSerializableTransaction,
  notifyRouted,
  routeAwaitingEnrollments,
} from "../lib/enrollment-service";
import {
  listStudentsQuerySchema,
  mergeGuestSchema,
  setStudentLevelSchema,
} from "../schemas/student.schema";

// "Alunos" do admin: contas (`User`) e convidados persistentes (`Guest`)
// numa lista só — é onde o admin dá o nível de cada um, e de onde ele
// escolhe quem inscrever. Convidado legado (só `Enrollment.guestName`) não
// é uma pessoa cadastrada e fica de fora.

type StudentRow = {
  kind: "user" | "guest";
  id: number;
  name: string;
  photoUrl: string | null;
  side: "LEFT" | "RIGHT" | null;
  level: string | null;
  lastEnrolledAt: Date | null;
};

// Folgado pra uma escola com um professor; a tela filtra/agrupa no
// aparelho. Com `search`, o admin está procurando alguém específico.
const LIST_LIMIT = 500;
const SEARCH_LIMIT = 30;

// `%` e `_` são curingas no LIKE do Postgres. Escapados aqui (com `!` como
// caractere de escape), o que o admin digita é sempre buscado literalmente.
function escapeLikePattern(value: string): string {
  return value.replace(/[!%_]/g, char => `!${char}`);
}

// Busca por pedaço do nome (sem diferenciar maiúsculas) ou, pra conta, pelo
// e-mail **inteiro** — o banco só tem o hash do e-mail (ver
// email-crypto.ts). `lastEnrolledAt` é o dia do último horário em que a
// pessoa se inscreveu, pra o admin priorizar quem joga.
export async function listStudents(req: Request, res: Response) {
  const result = listStudentsQuerySchema.safeParse(req.query);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  const search = result.data.search || null;
  const pattern = search ? `%${escapeLikePattern(search)}%` : null;
  const emailHash = search?.includes("@") ? hashEmail(search) : null;
  const limit = search ? SEARCH_LIMIT : LIST_LIMIT;

  const rows = await prisma.$queryRaw<StudentRow[]>(Prisma.sql`
    SELECT * FROM (
      SELECT 'user' AS "kind", u."id", u."name", u."photoUrl",
             u."preferredSide"::text AS "side", u."level",
             (SELECT MAX(t."date") FROM "Enrollment" e
                JOIN "TimeSlot" t ON t."id" = e."timeSlotId"
               WHERE e."userId" = u."id") AS "lastEnrolledAt"
      FROM "User" u
      WHERE ${pattern}::text IS NULL
         OR u."name" ILIKE ${pattern} ESCAPE '!'
         OR u."emailHash" = ${emailHash}
      UNION ALL
      SELECT 'guest' AS "kind", g."id", g."name", NULL AS "photoUrl",
             g."side"::text AS "side", g."level",
             (SELECT MAX(t."date") FROM "Enrollment" e
                JOIN "TimeSlot" t ON t."id" = e."timeSlotId"
               WHERE e."guestId" = g."id") AS "lastEnrolledAt"
      FROM "Guest" g
      WHERE ${pattern}::text IS NULL
         OR g."name" ILIKE ${pattern} ESCAPE '!'
    ) AS students
    ORDER BY "name" ASC, "kind" ASC, "id" ASC
    LIMIT ${limit}
  `);

  res.json(
    rows.map(row => ({
      ...row,
      lastEnrolledAt: row.lastEnrolledAt
        ? row.lastEnrolledAt.toISOString().slice(0, 10)
        : null,
    })),
  );
}

function parseId(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  return Number(value);
}

async function setLevel(
  req: Request,
  res: Response,
  update: (id: number, level: string | null) => Promise<unknown>,
) {
  const id = parseId(req.params.id);
  const result = setStudentLevelSchema.safeParse(req.body);

  if (id === null) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  try {
    await update(id, result.data.level);
    res.json({ id, level: result.data.level });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      res.status(404).json({ error: "Student not found" });
      return;
    }
    throw error;
  }
}

// Dar o nível também coloca nas turmas as inscrições dela que estavam
// "aguardando nível" (ver `routeAwaitingEnrollments`); as que já estavam
// numa turma ou na espera ficam como estão — o nível novo só vale pras
// próximas inscrições.
export function setUserLevel(req: Request, res: Response) {
  return setLevel(req, res, (id, level) =>
    setLevelAndRoute({ userId: id }, level),
  );
}

export function setGuestLevel(req: Request, res: Response) {
  return setLevel(req, res, (id, level) =>
    setLevelAndRoute({ guestId: id }, level),
  );
}

async function setLevelAndRoute(
  who: { userId: number } | { guestId: number },
  level: string | null,
) {
  const routed = await inSerializableTransaction(async tx => {
    if ("userId" in who) {
      await tx.user.update({ where: { id: who.userId }, data: { level } });
    } else {
      await tx.guest.update({ where: { id: who.guestId }, data: { level } });
    }
    return level === null ? [] : routeAwaitingEnrollments(tx, who, level);
  });
  notifyRouted(routed);
}

// Admin juntando um convidado duplicado numa conta ou em outro convidado
// (ver `mergeGuestInto`).
export async function mergeGuestHandler(req: Request, res: Response) {
  const result = mergeGuestSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  try {
    res.json(await mergeGuest(result.data.guestId, result.data.into));
  } catch (error) {
    if (error instanceof GuestMergeError) {
      res.status(409).json({ error: error.message });
      return;
    }
    throw error;
  }
}
