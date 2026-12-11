import { ClassLevel } from "@domain/aula/types";
import { Side } from "@domain/enrollment/types";

export type UserRole = "STUDENT" | "ADMIN";

// Usuário da sessão atual, como devolvido por /auth/me.
export type Me = {
  id: number;
  name: string;
  // `null` se o backend não conseguiu decifrar o e-mail guardado.
  email: string | null;
  photoUrl: string | null;
  role: UserRole;
  // Lado em que o usuário é inscrito em toda turma (escolhido uma vez no
  // perfil); `null` = ainda não escolheu e precisa passar pelo /perfil.
  preferredSide: Side | null;
  // Nível dado pelo professor; `null` = ainda não classificado.
  level: ClassLevel | null;
  // Celular mascarado ("(11) 9****-5678"); `null` em conta Google.
  phone: string | null;
  // Conta por celular tem senha; conta Google não.
  hasPassword: boolean;
  // Senha provisória definida pelo admin: precisa trocar antes de usar o app.
  mustChangePassword: boolean;
};

export type RegisterInput = {
  name: string;
  phone: string;
  preferredSide: Side;
  password: string;
};

export type PhoneLoginInput = {
  phone: string;
  password: string;
};

export type ChangePasswordInput = {
  currentPassword: string;
  newPassword: string;
};

// Começo de uma tentativa de login com Google (POST /auth/google/nonce).
// O segredo correspondente fica só no cookie httpOnly `login_nonce`.
export type GoogleLoginAttempt = {
  nonce: string;
};
