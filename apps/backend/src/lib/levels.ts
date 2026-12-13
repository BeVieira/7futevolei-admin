import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

// Níveis de aula (tabela `Level`). A API sempre fala do nível como
// `{ id, name }`; quem escolhe um nível manda só o `id`.

export type LevelDto = { id: number; name: string };

// O que se busca junto de uma turma, inscrição ou usuário pra devolver o
// nível (`include: { level: levelSelect }`).
export const levelSelect = { select: { id: true, name: true } } as const;

// Nível que não existe ou foi aposentado (`active = false`): não dá pra
// atribuir a aluno nem a turma nova, mas turmas e inscrições antigas
// continuam apontando pra ele.
export class LevelNotFoundError extends Error {
  constructor(message = "Nível não encontrado") {
    super(message);
    this.name = "LevelNotFoundError";
  }
}

export function serializeLevel(level: LevelDto): LevelDto;
export function serializeLevel(level: LevelDto | null): LevelDto | null;
export function serializeLevel(level: LevelDto | null): LevelDto | null {
  return level ? { id: level.id, name: level.name } : null;
}

// Níveis ativos, do mais fraco pro mais forte.
export function listActiveLevels(): Promise<LevelDto[]> {
  return prisma.level.findMany({
    where: { active: true },
    orderBy: { position: "asc" },
    select: levelSelect.select,
  });
}

// Confere que o nível existe e está ativo (devolve ele, com o nome).
export async function requireActiveLevel(
  levelId: number,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<LevelDto> {
  const level = await db.level.findFirst({
    where: { id: levelId, active: true },
    select: levelSelect.select,
  });
  if (!level) throw new LevelNotFoundError();
  return level;
}
