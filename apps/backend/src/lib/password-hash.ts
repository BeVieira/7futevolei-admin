import crypto from "node:crypto";

// Senha: scrypt (memória-intensivo, vem no Node — sem dependência nativa)
// com **salt aleatório de 16 bytes por senha**. O valor gravado carrega a
// versão e os parâmetros, então dá pra endurecer os parâmetros no futuro e
// regravar cada hash no próximo login (`needsRehash`):
//
//   scrypt$v1$<N>$<r>$<p>$<salt base64>$<hash base64>
//
// Parâmetros: N=2^15, r=8, p=3 — uma das combinações equivalentes
// recomendadas pela OWASP (~32 MiB por hash), mais leve que a de 128 MiB
// numa instância pequena. Ao mexer, mexa também no `maxmem`.
const PARAMS = { N: 2 ** 15, r: 8, p: 3 } as const;
const KEY_BYTES = 64;
const SALT_BYTES = 16;
const MAX_MEMORY_BYTES = 128 * 1024 * 1024;
const FORMAT = "scrypt$v1";

type ScryptParams = { N: number; r: number; p: number };

function derive(
  password: string,
  salt: Buffer,
  params: ScryptParams,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      // NFKC: a mesma senha digitada em teclados/sistemas que compõem
      // acentos de jeitos diferentes vira os mesmos bytes.
      password.normalize("NFKC"),
      salt,
      KEY_BYTES,
      { ...params, maxmem: MAX_MEMORY_BYTES },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(SALT_BYTES);
  const key = await derive(password, salt, PARAMS);
  return [
    FORMAT,
    PARAMS.N,
    PARAMS.r,
    PARAMS.p,
    salt.toString("base64"),
    key.toString("base64"),
  ].join("$");
}

function parse(stored: string) {
  const [scheme, version, n, r, p, salt, hash] = stored.split("$");
  if (`${scheme}$${version}` !== FORMAT || !salt || !hash) return null;
  const params = { N: Number(n), r: Number(r), p: Number(p) };
  if (!Object.values(params).every(Number.isInteger)) return null;
  return {
    params,
    salt: Buffer.from(salt, "base64"),
    hash: Buffer.from(hash, "base64"),
  };
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parsed = parse(stored);
  if (!parsed) return false;

  const key = await derive(password, parsed.salt, parsed.params);
  return (
    key.length === parsed.hash.length && crypto.timingSafeEqual(key, parsed.hash)
  );
}

// Hash gravado com parâmetros diferentes dos atuais: regravar no login.
export function needsRehash(stored: string): boolean {
  const parsed = parse(stored);
  if (!parsed) return true;
  return (
    parsed.params.N !== PARAMS.N ||
    parsed.params.r !== PARAMS.r ||
    parsed.params.p !== PARAMS.p
  );
}

// Login de um número que não existe também gasta o tempo de um scrypt,
// senão a resposta rápida denunciaria quais celulares têm conta.
let dummyHash: Promise<string> | null = null;
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword(crypto.randomBytes(16).toString("hex"));
  await verifyPassword(password, await dummyHash);
}
