import { Side } from "@domain/enrollment/types";

// Resultado da busca de usuários do admin (GET /users). `preferredSide`
// null = ainda não escolheu o lado no perfil, então não dá pra inscrever.
export type UserSearchResult = {
  id: number;
  name: string;
  photoUrl: string | null;
  preferredSide: Side | null;
  // Celular mascarado, só de conta por celular.
  phone: string | null;
};

// Resposta do reset de senha pelo admin: a senha provisória aparece uma vez.
export type PasswordResetResult = {
  temporaryPassword: string;
};
