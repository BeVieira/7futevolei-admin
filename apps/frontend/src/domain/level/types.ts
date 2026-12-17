// Nível de aula como a API devolve (`GET /levels` e dentro de turma,
// inscrição e aluno). Identificado pelo `id`: o `name` pode ser renomeado.
// `position` é a ordem do mais fraco pro mais forte; `canJoinLowerLevels`,
// se quem é desse nível também entra em turma de nível mais fraco.
export type Level = {
  id: number;
  name: string;
  position: number;
  canJoinLowerLevels: boolean;
};
