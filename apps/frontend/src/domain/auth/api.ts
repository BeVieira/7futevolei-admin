import { API_BASE_URL, apiFetch, handleResponse } from "@utils";
import {
  ChangePasswordInput,
  GoogleLoginAttempt,
  Me,
  PhoneLoginInput,
  RegisterInput,
} from "./types";

const BASE_URL = `${API_BASE_URL}/auth`;

// 401 depois da tentativa de renovação do `apiFetch` = ninguém logado, não
// um erro: devolve `null` pra quem chama distinguir "deslogado" de "falhou".
function getMe(): Promise<Me | null> {
  return apiFetch(`${BASE_URL}/me`).then(res =>
    res.status === 401 ? null : handleResponse<Me>(res),
  );
}

function logout(): Promise<void> {
  return fetch(`${BASE_URL}/logout`, {
    method: "POST",
    credentials: "include",
  }).then(res => handleResponse(res));
}

function createGoogleLoginAttempt(): Promise<GoogleLoginAttempt> {
  return fetch(`${BASE_URL}/google/nonce`, {
    method: "POST",
    credentials: "include",
  }).then(res => handleResponse(res));
}

// Endereço pra onde o Google posta o resultado do login no fluxo de
// redirect (ver `renderGoogleSignInButton` no service). Fixo na origem do
// front — de propósito **não** derivado de `VITE_API_URL`: é nessa origem
// que os cookies de sessão precisam ser gravados (em produção o rewrite da
// Vercel repassa pro backend), e é essa URL exata que fica cadastrada no
// console do Google.
function getGoogleLoginCallbackUrl(): string {
  return `${window.location.origin}/api/auth/google/callback`;
}

// Cadastro e login por celular usam `fetch` direto (não `apiFetch`): um 401
// aqui é "celular ou senha incorretos", não sessão vencida pra renovar.
function postJson<T>(path: string, body: unknown): Promise<T> {
  return fetch(`${BASE_URL}${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then(res => handleResponse<T>(res));
}

function register(input: RegisterInput): Promise<Me> {
  return postJson("/register", { ...input, acceptPrivacyNotice: true });
}

function loginWithPhone(input: PhoneLoginInput): Promise<Me> {
  return postJson("/login-phone", input);
}

function changePassword(input: ChangePasswordInput): Promise<Me> {
  return apiFetch(`${BASE_URL}/change-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }).then(res => handleResponse<Me>(res));
}

// 204 sem corpo; a senha só vai pra conta que tem senha. Erro de senha vem
// como 400 (não 401, que o `apiFetch` trataria como sessão vencida).
function deleteAccount(password?: string): Promise<void> {
  return apiFetch(`${BASE_URL}/account`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(password ? { password } : {}),
  }).then(res => handleResponse<void>(res));
}

export const authApi = {
  deleteAccount,
  register,
  loginWithPhone,
  changePassword,
  getMe,
  logout,
  createGoogleLoginAttempt,
  getGoogleLoginCallbackUrl,
};
