import { levelApi } from "./api";
import { Level } from "./types";

function listLevels() {
  return levelApi.listLevels();
}

// Dois níveis são o mesmo se têm o mesmo `id` (o objeto vem de respostas
// diferentes da API, então `===` não serve). Nível ausente nunca bate.
function isSameLevel(a: Level | null, b: Level | null): boolean {
  return a !== null && b !== null && a.id === b.id;
}

// Posição do nível na lista da API (do mais fraco pro mais forte). Nível que
// não está na lista (aposentado) vai pro fim.
function levelRank(levels: Level[], level: Level): number {
  const index = levels.findIndex(candidate => candidate.id === level.id);
  return index === -1 ? levels.length : index;
}

// Procura o nível pelo id na lista (ex.: o valor de um `<select>`).
function findLevelById(levels: Level[], id: unknown): Level | null {
  return levels.find(level => String(level.id) === String(id)) ?? null;
}

export const levelService = {
  listLevels,
  isSameLevel,
  levelRank,
  findLevelById,
};
