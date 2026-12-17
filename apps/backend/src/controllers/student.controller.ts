import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import {
  LevelDto,
  LevelNotFoundError,
  requireActiveLevel,
} from "../lib/levels";
import { hashEmail } from "../lib/email-crypto";
import { maskPhone, normalizeBrazilianMobile } from "../lib/phone";
import { decryptPhone, hashPhone } from "../lib/phone-crypto";
import {
  inSerializableTransaction,
  notifyRouted,
  routeAwaitingEnrollments,
} from "../lib/enrollment-service";
import {
  createGuestSchema,
  listStudentsQuerySchema,
  setStudentLevelSchema,
} from "../schemas/student.schema";

// "Alunos" do admin: as contas (`User`) numa lista só — é onde o admin dá o
// nível de cada um, e de onde ele escolhe quem inscrever. Conta excluída
// pelo próprio usuário (`deletedAt`) fica de fora.

type StudentRow = {
  id: number;
  name: string;
  photoUrl: string | null;
  side: "LEFT" | "RIGHT" | null;
  levelId: number | null;
  levelName: string | null;
  levelPosition: number | null;
  levelCanJoinLowerLevels: boolean | null;
  lastEnrolledAt: Date | null;
  phoneEncrypted: string | null;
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

// Busca por pedaço do nome (sem diferenciar maiúsculas), pelo e-mail
// **inteiro** (o banco só tem o hash — ver email-crypto.ts) ou pelo celular
// inteiro, em qualquer máscara. `lastEnrolledAt` é o dia do último horário em que a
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
  // Só tenta como celular o que não tem letra (nome com dígitos não vira
  // busca por número).
  const phone =
    search && !/[a-z@]/i.test(search) ? normalizeBrazilianMobile(search) : null;
  const phoneHash = phone ? hashPhone(phone) : null;
  const limit = search ? SEARCH_LIMIT : LIST_LIMIT;

  const rows = await prisma.$queryRaw<StudentRow[]>(Prisma.sql`
    SELECT u."id", u."name", u."photoUrl",
           u."preferredSide"::text AS "side", l."id" AS "levelId",
           l."name" AS "levelName", l."position" AS "levelPosition",
           l."canJoinLowerLevels" AS "levelCanJoinLowerLevels",
           u."phoneEncrypted",
           (SELECT MAX(t."date") FROM "Enrollment" e
              JOIN "TimeSlot" t ON t."id" = e."timeSlotId"
             WHERE e."userId" = u."id") AS "lastEnrolledAt"
    FROM "User" u
    LEFT JOIN "Level" l ON l."id" = u."levelId"
    WHERE u."deletedAt" IS NULL
      AND (
        ${pattern}::text IS NULL
        OR u."name" ILIKE ${pattern} ESCAPE '!'
        OR u."emailHash" = ${emailHash}
        OR u."phoneHash" = ${phoneHash}
      )
    ORDER BY u."name" ASC, u."id" ASC
    LIMIT ${limit}
  `);

  // O celular volta só mascarado, pra o admin distinguir homônimos.
  res.json(
    rows.map(
      ({
        phoneEncrypted,
        lastEnrolledAt,
        levelId,
        levelName,
        levelPosition,
        levelCanJoinLowerLevels,
        ...row
      }) => {
        const decrypted = phoneEncrypted ? decryptPhone(phoneEncrypted) : null;
        return {
          ...row,
          level:
            levelId !== null && levelName !== null
              ? {
                  id: levelId,
                  name: levelName,
                  position: levelPosition!,
                  canJoinLowerLevels: levelCanJoinLowerLevels!,
                }
              : null,
          phone: decrypted ? maskPhone(decrypted) : null,
          lastEnrolledAt: lastEnrolledAt
            ? lastEnrolledAt.toISOString().slice(0, 10)
            : null,
        };
      },
    ),
  );
}

// Admin cadastra um convidado (conta sem login; o `name` é um apelido). A
// resposta tem o formato de um item de `listStudents`, pra tela já poder
// selecioná-lo pra inscrever.
export async function createGuest(req: Request, res: Response) {
  const result = createGuestSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  const { name, side, levelId } = result.data;
  let level: LevelDto | null = null;
  try {
    level = levelId === null ? null : await requireActiveLevel(levelId);
  } catch (error) {
    if (error instanceof LevelNotFoundError) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
  const user = await prisma.user.create({
    data: { name, preferredSide: side, levelId, isGuest: true },
  });

  res.status(201).json({
    id: user.id,
    name: user.name,
    photoUrl: null,
    side,
    level,
    phone: null,
    lastEnrolledAt: null,
  });
}

function parseId(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  return Number(value);
}

async function setLevel(
  req: Request,
  res: Response,
  update: (id: number, levelId: number | null) => Promise<LevelDto | null>,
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
    const level = await update(id, result.data.levelId);
    res.json({ id, level });
  } catch (error) {
    if (error instanceof LevelNotFoundError) {
      res.status(400).json({ error: error.message });
      return;
    }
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
  return setLevel(req, res, (id, levelId) => setLevelAndRoute(id, levelId));
}

async function setLevelAndRoute(userId: number, levelId: number | null) {
  const { level, routed } = await inSerializableTransaction(async tx => {
    const level =
      levelId === null ? null : await requireActiveLevel(levelId, tx);
    await tx.user.update({ where: { id: userId }, data: { levelId } });
    const routed =
      level === null
        ? []
        : await routeAwaitingEnrollments(tx, { userId }, level);
    return { level, routed };
  });
  notifyRouted(routed);
  return level;
}
