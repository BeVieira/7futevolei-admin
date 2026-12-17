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

// Mesma regra do backend (`levelsOpenTo`): o aluno entra na turma do próprio
// nível e, se o nível dele tem `canJoinLowerLevels`, nas de nível mais fraco.
// Sem nível não entra em nenhuma (fica aguardando nível).
function canUseCourtOfLevel(student: Level | null, courtLevel: Level): boolean {
  if (student === null) return false;
  return (
    isSameLevel(student, courtLevel) ||
    (student.canJoinLowerLevels === true &&
      courtLevel.position < student.position)
  );
}

// Ordem de preferência das turmas de um aluno (menor primeiro): a do próprio
// nível, depois as de baixo, da mais próxima pra mais distante.
function courtPreference(student: Level, courtLevel: Level): number {
  return isSameLevel(student, courtLevel)
    ? -Number.MAX_SAFE_INTEGER
    : -courtLevel.position;
}

// Palavras de nível que a gente abrevia (pra caber num botão estreito).
const WORD_ABBREVIATIONS: Record<string, string> = {
  iniciante: "Inic.",
  intermediário: "Interm.",
  avançado: "Avanç.",
};

// Nome curto pro celular: "Avançado B" vira "Avanç. B". Palavra conhecida
// usa a abreviação acima; outra palavra longa (nível novo, renomeado) é
// cortada em 5 letras com ponto; o resto (letras soltas como "A" e "B")
// fica como está.
function shortLevelName(level: Level): string {
  return level.name
    .split(" ")
    .map(
      word =>
        WORD_ABBREVIATIONS[word.toLowerCase()] ??
        (word.length > 8 ? `${word.slice(0, 5)}.` : word),
    )
    .join(" ");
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
  canUseCourtOfLevel,
  courtPreference,
  shortLevelName,
  levelRank,
  findLevelById,
};
