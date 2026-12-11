import { decryptText, encryptText, hmacHex, readKey } from "./pii-crypto";

// O celular do usuário não fica em texto no banco, igual ao e-mail (ver
// email-crypto.ts), em duas formas com chaves próprias (só no env do
// backend):
//
// - `phoneHash` — HMAC-SHA256 (`PHONE_HASH_KEY`) do número em E.164
//   (ver phone.ts). É o identificador da conta: login, unicidade (índice
//   único) e busca exata do admin. A chave é o que protege: sem ela, qualquer
//   um testaria os ~10^9 celulares brasileiros contra um hash em minutos.
// - `phoneEncrypted` — AES-256-GCM (`PHONE_ENCRYPTION_KEY`). Só serve pra
//   **mostrar** o número de volta (perfil, telas do admin, sempre
//   mascarado). Não dá pra buscar por ele.
//
// Trocar qualquer uma das chaves invalida o que já está gravado: o hash
// deixa de bater (ninguém consegue entrar) e a cifra deixa de abrir. Não
// troque sem necessidade — e guarde as duas num cofre.

const PHONE_HASH_KEY = readKey("PHONE_HASH_KEY");
const PHONE_ENCRYPTION_KEY = readKey("PHONE_ENCRYPTION_KEY");

// Recebe o E.164 já normalizado (`normalizeBrazilianMobile`).
export function hashPhone(e164: string): string {
  return hmacHex(PHONE_HASH_KEY, e164);
}

export function encryptPhone(e164: string): string {
  return encryptText(PHONE_ENCRYPTION_KEY, e164);
}

export function decryptPhone(value: string): string | null {
  return decryptText(PHONE_ENCRYPTION_KEY, value);
}
