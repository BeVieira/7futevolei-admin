import crypto from "node:crypto";

// Blocos comuns da proteção de dado pessoal guardado no banco (e-mail,
// celular): um HMAC determinístico pra comparar/buscar e uma cifra AES-GCM
// pra mostrar o valor de volta. Cada dado usa as próprias chaves (ver
// email-crypto.ts e phone-crypto.ts) — vazar uma não entrega as outras.

export function readKey(name: string): Buffer {
  const key = process.env[name];
  if (!key) {
    throw new Error(`${name} não configurado`);
  }
  const bytes = Buffer.from(key, "hex");
  if (bytes.length !== 32 || bytes.toString("hex") !== key.toLowerCase()) {
    throw new Error(`${name} precisa ser 32 bytes em hex (openssl rand -hex 32)`);
  }
  return bytes;
}

const CIPHER = "aes-256-gcm";
const IV_BYTES = 12;
// Prefixo de versão no valor gravado: permite trocar o formato/algoritmo
// depois sem ambiguidade sobre o que já está no banco.
const FORMAT_VERSION = "v1";

// HMAC-SHA256 em hex. Determinístico (mesmo valor → mesmo hash), então serve
// pra comparar. HMAC em vez de SHA-256 puro: dado de pouca entropia (e-mail,
// celular) seria testável por força bruta com um dump do banco se o hash não
// dependesse de uma chave secreta.
export function hmacHex(key: Buffer, value: string): string {
  return crypto.createHmac("sha256", key).update(value).digest("hex");
}

// `v1:<iv>:<tag>:<texto cifrado>`, cada parte em base64. IV aleatório, então
// o resultado muda a cada gravação (não dá pra buscar por ele).
export function encryptText(key: Buffer, value: string): string {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(CIPHER, key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [FORMAT_VERSION, iv, cipher.getAuthTag(), ciphertext]
    .map(part => (typeof part === "string" ? part : part.toString("base64")))
    .join(":");
}

// `null` se o valor não decifra (chave trocada, valor corrompido): quem
// chama mostra a tela sem o dado em vez de derrubar a requisição.
export function decryptText(key: Buffer, value: string): string | null {
  const [version, iv, tag, ciphertext] = value.split(":");
  if (version !== FORMAT_VERSION || !iv || !tag || !ciphertext) return null;

  try {
    const decipher = crypto.createDecipheriv(
      CIPHER,
      key,
      Buffer.from(iv, "base64"),
    );
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
