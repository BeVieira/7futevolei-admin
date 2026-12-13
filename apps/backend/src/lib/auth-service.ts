import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { Prisma, User, UserRole } from "@prisma/client";
import { prisma } from "./prisma";
import { LevelDto, levelSelect } from "./levels";
import { GoogleProfile } from "./google-auth";
import { decryptEmail, encryptEmail, hashEmail } from "./email-crypto";
import { decryptPhone, encryptPhone, hashPhone } from "./phone-crypto";
import { maskPhone } from "./phone";
import {
  hashPassword,
  needsRehash,
  verifyAgainstDummy,
  verifyPassword,
} from "./password-hash";

export class InvalidSessionError extends Error {
  constructor(message = "Sessão inválida ou expirada") {
    super(message);
    this.name = "InvalidSessionError";
  }
}

function readJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET não configurado");
  }
  return secret;
}

const JWT_SECRET: string = readJwtSecret();
// Fixado explicitamente na assinatura e na verificação: um token com outro
// `alg` no cabeçalho é recusado em vez de aceito pelo que ele mesmo declara.
const JWT_ALGORITHM = "HS256";

const DAY_MS = 24 * 60 * 60 * 1000;

const ACCESS_TOKEN_TTL_SECONDS = 5 * 60;

// Longo de propósito pro aluno: o app instalado no celular não deve pedir
// login de novo toda semana. Cada renovação emite um refresh novo, então
// quem abre o app pelo menos uma vez dentro do prazo nunca precisa logar de
// novo. Admin tem prazo menor — a sessão dele pode mexer em turmas e
// comprovantes, então um aparelho esquecido logado expira antes.
const REFRESH_TTL_MS_BY_ROLE: Record<UserRole, number> = {
  STUDENT: 90 * DAY_MS,
  ADMIN: 30 * DAY_MS,
};

// Janela em que o refresh token da rotação anterior ainda é aceito (ver
// `refreshSession`).
const REFRESH_REUSE_GRACE_MS = 10 * 1000;

// Guardado já como hash (ver email-crypto.ts): o banco só tem o hash do
// e-mail, então é hash contra hash. `hashEmail` normaliza maiúsculas.
const ADMIN_EMAIL_HASHES = new Set(
  (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map(email => email.trim())
    .filter(Boolean)
    .map(hashEmail),
);

export const ACCESS_COOKIE_NAME = "access_token";
export const ACCESS_COOKIE_MAX_AGE_MS = ACCESS_TOKEN_TTL_SECONDS * 1000;

// Path restrito a /api/auth: esse cookie só precisa ir pro backend nas
// chamadas de /refresh e /logout, nunca nas demais rotas (que só olham o
// access token) — reduz a exposição dele a cada requisição. A validade do
// cookie acompanha a do token, que depende do papel (ver
// `SessionTokens.refreshMaxAgeMs`).
export const REFRESH_COOKIE_NAME = "refresh_token";
export const REFRESH_COOKIE_PATH = "/api/auth";

// Cookies do login antigo de usuário/senha. Ninguém mais os emite, mas um
// navegador que logou antes da troca pro Google ainda pode tê-los — o
// logout limpa pra não ficarem pendurados.
export const LEGACY_COOKIES = [
  { name: "admin_token", path: "/" },
  { name: "admin_refresh_token", path: "/api/auth" },
] as const;

// `sid` é o id do registro em `Session` (o aparelho/navegador); `jti` é o
// id deste token específico, rotacionado a cada renovação.
export type SessionTokenPayload = {
  sub: number;
  role: UserRole;
  jti: string;
  sid: string;
  type: "access" | "refresh";
};

// O que os middlewares de autenticação deixam em `res.locals.user`.
export type SessionUser = {
  id: number;
  role: UserRole;
  // Sessão (aparelho) da requisição: trocar a senha derruba as outras.
  sessionId: string;
};

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  refreshMaxAgeMs: number;
};

// Formato devolvido ao front por /auth/refresh, /auth/me e
// PATCH /users/me. `email` é decifrado de `emailEncrypted`; `null` se não
// der (chave trocada ou valor corrompido) ou se a conta for por celular.
// `phone` vai sempre mascarado.
export type UserProfile = Pick<
  User,
  "id" | "name" | "photoUrl" | "role" | "preferredSide" | "mustChangePassword"
> & {
  level: LevelDto | null;
  email: string | null;
  phone: string | null;
  hasPassword: boolean;
};

// Async só pra buscar o nível (`{ id, name }`) pelo `levelId` da conta.
export async function toUserProfile(user: User): Promise<UserProfile> {
  const level =
    user.levelId === null
      ? null
      : await prisma.level.findUnique({
          where: { id: user.levelId },
          select: levelSelect.select,
        });
  const phone = user.phoneEncrypted ? decryptPhone(user.phoneEncrypted) : null;
  return {
    id: user.id,
    name: user.name,
    email: user.emailEncrypted ? decryptEmail(user.emailEncrypted) : null,
    phone: phone ? maskPhone(phone) : null,
    photoUrl: user.photoUrl,
    role: user.role,
    preferredSide: user.preferredSide,
    level,
    mustChangePassword: user.mustChangePassword,
    hasPassword: user.passwordHash !== null,
  };
}

// Conta por celular não tem e-mail: nunca é admin (admin entra pelo Google).
function roleForEmailHash(emailHash: string | null): UserRole {
  return emailHash && ADMIN_EMAIL_HASHES.has(emailHash) ? "ADMIN" : "STUDENT";
}

// Mudança de papel é rara e sensível (quem vira admin passa a mexer em
// turmas e comprovantes) — fica no log pra dar pra conferir depois. Pelo
// id e nome, nunca o e-mail: log também é armazenamento.
function logRoleChange(user: User, from: UserRole | null, to: UserRole) {
  if (from === to) return;
  console.log(
    `[auth] papel do usuário #${user.id} (${user.name}): ${from ?? "(conta nova)"} → ${to} (ADMIN_EMAILS)`,
  );
}

// Primeiro login cria a conta; os seguintes atualizam só o que vem do
// Google (e-mail, foto) e o papel — recalculado a cada login a partir de
// `ADMIN_EMAILS`, então tirar um e-mail da lista rebaixa o admin no próximo
// login (ou na próxima renovação, ver `refreshSession`). `name` nunca é
// sobrescrito depois de criado: o usuário pode editá-lo no perfil.
export async function upsertUserFromGoogle(profile: GoogleProfile) {
  const emailHash = hashEmail(profile.email);
  const emailEncrypted = encryptEmail(profile.email);
  const role = roleForEmailHash(emailHash);
  const existing = await prisma.user.findUnique({
    where: { googleId: profile.googleId },
    select: { role: true, photoUploaded: true },
  });

  const user = await prisma.user.upsert({
    where: { googleId: profile.googleId },
    create: {
      googleId: profile.googleId,
      emailHash,
      emailEncrypted,
      name: profile.name,
      photoUrl: profile.photoUrl,
      role,
    },
    update: {
      emailHash,
      emailEncrypted,
      // A foto que o próprio usuário enviou prevalece sobre a do Google.
      ...(existing?.photoUploaded ? {} : { photoUrl: profile.photoUrl }),
      role,
    },
  });

  if (role === "ADMIN" || existing?.role === "ADMIN") {
    logRoleChange(user, existing?.role ?? null, role);
  }

  return user;
}

// ---------------------------------------------------------------------------
// Conta por celular + senha
// ---------------------------------------------------------------------------

// Versão do aviso de privacidade que o aluno aceitou no cadastro (LGPD
// art. 9). Ao mudar o texto do aviso, mude a versão.
export const PRIVACY_NOTICE_VERSION = "2026-12";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// 5 senhas erradas seguidas bloqueiam o login por 15 minutos. Acerto zera.
const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

export class PhoneAlreadyRegisteredError extends Error {
  constructor() {
    super("Já existe uma conta com esse celular");
    this.name = "PhoneAlreadyRegisteredError";
  }
}

// Mensagem única pra celular inexistente e senha errada: não revela quais
// celulares têm conta.
export class InvalidCredentialsError extends Error {
  constructor() {
    super("Celular ou senha incorretos");
    this.name = "InvalidCredentialsError";
  }
}

export class AccountLockedError extends Error {
  constructor(public readonly lockedUntil: Date) {
    super("Muitas tentativas. Tente novamente mais tarde");
    this.name = "AccountLockedError";
  }
}

export class UserNotFoundError extends Error {
  constructor() {
    super("Usuário não encontrado");
    this.name = "UserNotFoundError";
  }
}

// Conta Google (sem senha): não há o que trocar nem resetar.
export class NoPasswordError extends Error {
  constructor() {
    super("Essa conta não usa senha");
    this.name = "NoPasswordError";
  }
}

// `phone` já em E.164 (`normalizeBrazilianMobile`). Conta nova é sempre
// STUDENT: sem e-mail não há como entrar em `ADMIN_EMAILS`.
export async function registerWithPhone(input: {
  name: string;
  phone: string;
  preferredSide: "LEFT" | "RIGHT";
  password: string;
}): Promise<User> {
  const passwordHash = await hashPassword(input.password);

  try {
    return await prisma.user.create({
      data: {
        name: input.name,
        phoneHash: hashPhone(input.phone),
        phoneEncrypted: encryptPhone(input.phone),
        passwordHash,
        preferredSide: input.preferredSide,
        role: "STUDENT",
        privacyAcceptedAt: new Date(),
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new PhoneAlreadyRegisteredError();
    }
    throw error;
  }
}

// Conta uma senha errada; no limite, bloqueia e zera o contador.
export async function registerFailedAttempt(userId: number): Promise<void> {
  const { failedLoginCount } = await prisma.user.update({
    where: { id: userId },
    data: { failedLoginCount: { increment: 1 } },
    select: { failedLoginCount: true },
  });

  if (failedLoginCount >= MAX_FAILED_LOGINS) {
    await prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginCount: 0,
        lockedUntil: new Date(Date.now() + LOCK_DURATION_MS),
      },
    });
  }
}

export async function loginWithPhone(
  phone: string,
  password: string,
): Promise<User> {
  const user = await prisma.user.findUnique({
    where: { phoneHash: hashPhone(phone) },
  });

  if (!user || !user.passwordHash) {
    // Gasta o mesmo tempo de um scrypt de verdade (não denuncia o número).
    await verifyAgainstDummy(password);
    throw new InvalidCredentialsError();
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AccountLockedError(user.lockedUntil);
  }

  if (!(await verifyPassword(password, user.passwordHash))) {
    await registerFailedAttempt(user.id);
    throw new InvalidCredentialsError();
  }

  const data: Prisma.UserUpdateInput = {};
  if (user.failedLoginCount > 0 || user.lockedUntil) {
    data.failedLoginCount = 0;
    data.lockedUntil = null;
  }
  // Parâmetros do hash mudaram desde que a senha foi gravada: regrava agora
  // que temos a senha em mãos.
  if (needsRehash(user.passwordHash)) {
    data.passwordHash = await hashPassword(password);
  }
  if (Object.keys(data).length === 0) return user;

  return prisma.user.update({ where: { id: user.id }, data });
}

// Troca a própria senha. Exige a atual (inclusive a provisória do admin) e
// derruba as sessões dos outros aparelhos, mantendo só a atual.
export async function changePassword(
  userId: number,
  currentSessionId: string,
  currentPassword: string,
  newPassword: string,
): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new UserNotFoundError();
  if (!user.passwordHash) throw new NoPasswordError();

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AccountLockedError(user.lockedUntil);
  }

  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    await registerFailedAttempt(user.id);
    throw new InvalidCredentialsError();
  }

  const passwordHash = await hashPassword(newPassword);
  const [updated] = await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: false,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    }),
    prisma.session.deleteMany({
      where: { userId, id: { not: currentSessionId } },
    }),
  ]);
  return updated;
}

// Sem 0/O, 1/I/l: a senha provisória é ditada/lida pelo WhatsApp.
const TEMP_PASSWORD_ALPHABET =
  "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TEMP_PASSWORD_LENGTH = 12;

function generateTempPassword(): string {
  return Array.from(
    { length: TEMP_PASSWORD_LENGTH },
    () =>
      TEMP_PASSWORD_ALPHABET[crypto.randomInt(TEMP_PASSWORD_ALPHABET.length)],
  ).join("");
}

// Reset feito pelo admin (v1 não tem e-mail/SMS). Devolve a senha provisória
// em texto: só aparece nessa resposta, nunca é gravada nem logada. O aluno é
// obrigado a trocá-la (`mustChangePassword`, hoje só o front respeita) e
// todas as sessões dele caem.
export async function adminResetPassword(userId: number): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true },
  });
  if (!user) throw new UserNotFoundError();
  if (!user.passwordHash) throw new NoPasswordError();

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: true,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    }),
    prisma.session.deleteMany({ where: { userId } }),
  ]);

  console.log(`[auth] senha do usuário #${userId} redefinida pelo admin`);
  return tempPassword;
}

function signSessionToken(
  payload: SessionTokenPayload,
  ttlSeconds: number,
): string {
  return jwt.sign(payload, JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: ttlSeconds,
  });
}

export function verifySessionToken(token: string): SessionTokenPayload {
  return jwt.verify(token, JWT_SECRET, {
    algorithms: [JWT_ALGORITHM],
  }) as unknown as SessionTokenPayload;
}

// Verifica a assinatura ignorando expiração — usado só no logout, pra
// conseguir identificar a sessão de um token já vencido (access ou refresh)
// e apagá-la mesmo assim.
export function decodeSessionTokenIgnoringExpiry(
  token: string,
): SessionTokenPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET, {
      algorithms: [JWT_ALGORITHM],
      ignoreExpiration: true,
    }) as unknown as SessionTokenPayload;
  } catch {
    return null;
  }
}

function signSessionPair(
  user: { id: number; role: UserRole },
  session: { id: string; accessJti: string; refreshJti: string },
): SessionTokens {
  const refreshMaxAgeMs = REFRESH_TTL_MS_BY_ROLE[user.role];
  const base = { sub: user.id, role: user.role, sid: session.id };

  return {
    accessToken: signSessionToken(
      { ...base, jti: session.accessJti, type: "access" },
      ACCESS_TOKEN_TTL_SECONDS,
    ),
    refreshToken: signSessionToken(
      { ...base, jti: session.refreshJti, type: "refresh" },
      refreshMaxAgeMs / 1000,
    ),
    refreshMaxAgeMs,
  };
}

// Cada login cria um registro em `Session` (um por aparelho/navegador) com
// o `jti` vigente de cada token do par. Em vez de só conferir
// assinatura/validade do JWT (que continuaria válido até expirar), cada uso
// confere se o `jti` do token ainda é o gravado naquela sessão — é isso que
// permite revogar antes de expirar. Login num aparelho não mexe nas sessões
// dos outros; refresh rotaciona os dois `jti` só da própria sessão; logout
// apaga só a própria sessão.
//
// O `jti` é guardado puro, sem hash: sozinho ele não serve pra nada — pra
// virar um token aceito precisa ser assinado com `JWT_SECRET`, que não
// está no banco.
export async function issueSession(user: {
  id: number;
  role: UserRole;
}): Promise<SessionTokens> {
  const session = {
    id: crypto.randomUUID(),
    accessJti: crypto.randomUUID(),
    refreshJti: crypto.randomUUID(),
  };

  // Aproveita o login pra varrer as sessões vencidas desse usuário — sem
  // isso a tabela só cresceria com aparelhos que nunca mais voltaram.
  await prisma.$transaction([
    prisma.session.deleteMany({
      where: { userId: user.id, expiresAt: { lt: new Date() } },
    }),
    prisma.session.create({
      data: {
        ...session,
        userId: user.id,
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS_BY_ROLE[user.role]),
      },
    }),
  ]);

  return signSessionPair(user, session);
}

// Renova a sessão a partir do refresh token: confere assinatura, validade
// e que o `jti` ainda é o vigente naquela sessão, e então emite um par
// access+refresh novo — o que já invalida os dois tokens anteriores dessa
// sessão (as outras sessões do usuário não são afetadas).
//
// O papel é **recalculado** aqui a partir de `ADMIN_EMAILS` (e gravado se
// mudou), não copiado do token antigo — senão um admin tirado da lista
// continuaria admin enquanto renovasse a sessão, sem nunca logar de novo.
//
// A rotação é um compare-and-swap: o `updateMany` só troca os `jti` se o
// refresh apresentado ainda for o vigente, então duas renovações
// simultâneas com o mesmo token não rotacionam duas vezes. A perdedora (ou
// um aparelho cuja resposta da renovação se perdeu — PWA do iOS voltando do
// segundo plano no meio da requisição) chega com o refresh da rotação
// anterior: dentro de `REFRESH_REUSE_GRACE_MS` ela recebe o par vigente
// reassinado (mesmos `jti`, nada é rotacionado de novo). Qualquer outro
// refresh que não seja o vigente (o anterior fora da janela, ou um mais
// velho) é tratado como reuso de token — sinal de que alguém pode ter
// copiado o refresh — e **apaga a sessão** inteira: o dono legítimo
// precisa logar de novo, mas quem copiou também perde o acesso.
export async function refreshSession(
  refreshToken: string,
): Promise<SessionTokens & { user: User }> {
  let payload: SessionTokenPayload;

  try {
    payload = verifySessionToken(refreshToken);
  } catch {
    throw new InvalidSessionError();
  }

  if (payload.type !== "refresh" || !payload.sid) {
    throw new InvalidSessionError();
  }

  const session = await prisma.session.findUnique({
    where: { id: payload.sid },
    include: { user: true },
  });

  if (
    !session ||
    session.userId !== payload.sub ||
    session.expiresAt < new Date()
  ) {
    throw new InvalidSessionError();
  }

  const user = await syncRole(session.user);

  if (session.refreshJti !== payload.jti) {
    const isRecentRotation =
      session.previousRefreshJti === payload.jti &&
      Date.now() - session.lastUsedAt.getTime() < REFRESH_REUSE_GRACE_MS;

    if (!isRecentRotation) {
      await revokeSession(session.id);
      throw new InvalidSessionError();
    }
    // A validade (`expiresAt`) já foi conferida acima, antes de qualquer
    // ramo: o par reassinado nunca estende uma sessão vencida.
    return { ...signSessionPair(user, session), user };
  }

  const rotated = {
    id: session.id,
    accessJti: crypto.randomUUID(),
    refreshJti: crypto.randomUUID(),
  };

  const { count } = await prisma.session.updateMany({
    where: { id: session.id, refreshJti: payload.jti },
    data: {
      accessJti: rotated.accessJti,
      refreshJti: rotated.refreshJti,
      previousRefreshJti: payload.jti,
      lastUsedAt: new Date(),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS_BY_ROLE[user.role]),
    },
  });

  if (count !== 1) {
    // Outra renovação com o mesmo token ganhou a corrida entre a leitura e
    // o update: o par vigente agora é o dela.
    const current = await prisma.session.findUnique({
      where: { id: session.id },
    });
    if (!current || current.previousRefreshJti !== payload.jti) {
      if (current) await revokeSession(current.id);
      throw new InvalidSessionError();
    }
    return { ...signSessionPair(user, current), user };
  }

  return { ...signSessionPair(user, rotated), user };
}

async function revokeSession(sessionId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { id: sessionId } });
}

async function syncRole(user: User): Promise<User> {
  const role = roleForEmailHash(user.emailHash);
  if (role === user.role) return user;

  logRoleChange(user, user.role, role);
  return prisma.user.update({ where: { id: user.id }, data: { role } });
}

// Apaga só a sessão do token apresentado (este aparelho/navegador). O
// filtro por `userId` é redundante com a assinatura do token, mas garante
// que nunca se apaga sessão de outro usuário.
export async function invalidateSession(
  payload: SessionTokenPayload,
): Promise<void> {
  if (!payload.sid) return;

  await prisma.session.deleteMany({
    where: { id: payload.sid, userId: payload.sub },
  });
}

// Busca pela PK da sessão (`sid`) a cada requisição protegida.
export async function isSessionActive(
  payload: SessionTokenPayload,
): Promise<boolean> {
  if (payload.type !== "access" || !payload.sid) return false;

  const session = await prisma.session.findUnique({
    where: { id: payload.sid },
    select: { userId: true, accessJti: true },
  });
  return session?.userId === payload.sub && session.accessJti === payload.jti;
}
