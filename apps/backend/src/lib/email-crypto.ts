import { decryptText, encryptText, hmacHex, readKey } from "./pii-crypto";

// O e-mail do usuário não fica em texto no banco. Vai em duas formas, cada
// uma com a sua chave secreta (só no env do backend):
//
// - `emailHash` — HMAC-SHA256 (`EMAIL_HASH_KEY`). Determinístico (mesmo
//   e-mail → mesmo hash), então serve pra comparar: conta Google repetida
//   (índice único), papel de admin (`ADMIN_EMAILS`) e busca exata do
//   admin. HMAC em vez de SHA-256 puro: e-mail tem pouca entropia, e quem
//   pegasse um dump do banco conseguiria testar listas de e-mails contra
//   um hash sem chave.
// - `emailEncrypted` — AES-256-GCM (`EMAIL_ENCRYPTION_KEY`), com IV
//   aleatório. Só serve pra **mostrar** o e-mail de volta (perfil); por ser
//   diferente a cada gravação, não dá pra buscar nem indexar por ele.
//
// Chaves separadas: vazar uma não entrega a outra. Trocar qualquer uma
// invalida o que já está gravado: cada conta se corrige sozinha no próximo
// login (o upsert regrava as duas a partir do e-mail que vem do Google),
// mas até lá admin perde o papel na renovação (hash) e o perfil fica sem
// e-mail (criptografia). Não troque sem necessidade.
//
// As primitivas (HMAC, AES-GCM, formato `v1:iv:tag:ct`) ficam em
// pii-crypto.ts, compartilhadas com o celular (phone-crypto.ts).

const EMAIL_HASH_KEY = readKey("EMAIL_HASH_KEY");
const EMAIL_ENCRYPTION_KEY = readKey("EMAIL_ENCRYPTION_KEY");

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Normaliza antes de hashear (o Google já devolve em minúsculas, mas
// `ADMIN_EMAILS` e a busca do admin são digitados à mão).
export function hashEmail(email: string): string {
  return hmacHex(EMAIL_HASH_KEY, normalizeEmail(email));
}

export function encryptEmail(email: string): string {
  return encryptText(EMAIL_ENCRYPTION_KEY, normalizeEmail(email));
}

// `null` se o valor não decifra (chave trocada, valor corrompido): quem
// chama mostra o perfil sem e-mail em vez de derrubar a requisição.
export function decryptEmail(value: string): string | null {
  return decryptText(EMAIL_ENCRYPTION_KEY, value);
}
