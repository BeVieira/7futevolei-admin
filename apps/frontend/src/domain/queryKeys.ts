export enum DomainQueryKey {
  TimeSlots = "timeSlots",
  TimeSlotDetail = "timeSlot",
  ClassDraft = "classDraft",
  MyEnrollments = "myEnrollments",
  Me = "me",
  GoogleSignIn = "googleSignIn",
  PushStatus = "pushStatus",
  Students = "students",
  Levels = "levels",
  Users = "users",
  PushInvite = "pushInvite",
  PushSync = "pushSync",
}

export const queryKeys = {
  auth: {
    me: [DomainQueryKey.Me] as const,
    googleSignIn: [DomainQueryKey.GoogleSignIn] as const,
  },
  timeSlots: {
    all: [DomainQueryKey.TimeSlots] as const,
    byDate: (date: string) => [DomainQueryKey.TimeSlots, date] as const,
    detail: (id: number) => [DomainQueryKey.TimeSlotDetail, id] as const,
    // Prefixo de todos os detalhes (públicos e do admin) de qualquer horário.
    allDetails: [DomainQueryKey.TimeSlotDetail] as const,
    // Prefixada com `detail(id)` de propósito: toda mutation que invalida o
    // detalhe público de um horário também invalida a visão do admin dele.
    adminDetail: (id: number) =>
      [DomainQueryKey.TimeSlotDetail, id, "admin"] as const,
    // "month" prefixado com TimeSlots de propósito: invalidar
    // queryKeys.timeSlots.all (ex.: após postar um dia) também invalida os
    // pontinhos do calendário.
    byMonth: (month: string) =>
      [DomainQueryKey.TimeSlots, "month", month] as const,
    nextAvailableDate: [DomainQueryKey.TimeSlots, "nextAvailableDate"] as const,
    // Último aviso de "turmas abertas" disparado hoje (admin).
    openingNotificationToday: [
      DomainQueryKey.TimeSlots,
      "openingNotificationToday",
    ] as const,
  },
  // Rascunho do dia do admin — vem do navegador, não da API. Fora de
  // `Classes` de propósito: invalidar as turmas não relê o rascunho.
  classDraft: [DomainQueryKey.ClassDraft] as const,
  push: {
    status: [DomainQueryKey.PushStatus] as const,
    inviteDismissed: [DomainQueryKey.PushInvite] as const,
    sync: (userId: number) => [DomainQueryKey.PushSync, userId] as const,
  },
  enrollments: {
    // Inscrições do usuário logado — quem é vem da sessão, então a key não
    // leva parâmetro. O logout remove essa query.
    mine: [DomainQueryKey.MyEnrollments] as const,
  },
  // Busca de contas da tela de senhas do admin.
  users: {
    search: (search: string) => [DomainQueryKey.Users, search] as const,
  },
  // Níveis de aula (`GET /levels`): mudam raramente.
  levels: {
    all: [DomainQueryKey.Levels] as const,
  },
  students: {
    // Lista inteira (tela "Alunos") e busca (inscrever alguém) com o mesmo
    // prefixo: classificar um aluno invalida as duas.
    all: [DomainQueryKey.Students] as const,
    search: (search: string) =>
      [DomainQueryKey.Students, "search", search] as const,
  },
};
