import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

// Níveis de aula (tabela `Level`). A API sempre fala do nível como
// `LevelDto`; quem escolhe um nível manda só o `id`.

// `position` e `canJoinLowerLevels` vão junto pro front aplicar a mesma regra
// de "em quais turmas esse aluno entra" que o backend (ver `levelsOpenTo`).
export type LevelDto = {
  id: number;
  name: string;
  position: number;
  canJoinLowerLevels: boolean;
};

// O que se busca junto de uma turma, inscrição ou usuário pra devolver o
// nível (`include: { level: levelSelect }`).
export const levelSelect = {
  select: {
    id: true,
    name: true,
    position: true,
    canJoinLowerLevels: true,
  },
} as const;

// A parte do nível que decide em qual turma alguém entra.
export type LevelRule = {
  id: number;
  position: number;
  canJoinLowerLevels: boolean;
};

// Todos os níveis (inclusive os aposentados: turmas antigas ainda apontam
// pra eles), pra aplicar as regras de elegibilidade abaixo.
export function loadLevelRules(
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<LevelRule[]> {
  return db.level.findMany({
    select: { id: true, position: true, canJoinLowerLevels: true },
  });
}

// Níveis de turma em que um aluno de `levelId` entra, na ordem de
// preferência: o dele primeiro; se `canJoinLowerLevels`, depois os mais
// fracos, do mais próximo pro mais distante. Nível desconhecido: só ele.
export function levelsOpenTo(rules: LevelRule[], levelId: number): number[] {
  const own = rules.find(rule => rule.id === levelId);
  if (!own?.canJoinLowerLevels) return [levelId];
  const lower = rules
    .filter(rule => rule.position < own.position)
    .sort((a, b) => b.position - a.position)
    .map(rule => rule.id);
  return [levelId, ...lower];
}

// O inverso: níveis de aluno que entram numa turma de `courtLevelId` (o
// próprio e os mais fortes com `canJoinLowerLevels`).
export function levelsThatCanUse(
  rules: LevelRule[],
  courtLevelId: number,
): number[] {
  const court = rules.find(rule => rule.id === courtLevelId);
  const higher = rules
    .filter(
      rule =>
        court !== undefined &&
        rule.canJoinLowerLevels &&
        rule.position > court.position,
    )
    .map(rule => rule.id);
  return [courtLevelId, ...higher];
}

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
  return level
    ? {
        id: level.id,
        name: level.name,
        position: level.position,
        canJoinLowerLevels: level.canJoinLowerLevels,
      }
    : null;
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
