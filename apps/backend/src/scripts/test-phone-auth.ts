import assert from "node:assert/strict";
import { prisma } from "../lib/prisma";
import {
  AccountLockedError,
  InvalidCredentialsError,
  NoPasswordError,
  PhoneAlreadyRegisteredError,
  adminResetPassword,
  changePassword,
  issueSession,
  loginWithPhone,
  refreshSession,
  registerWithPhone,
  toUserProfile,
} from "../lib/auth-service";
import { maskPhone, normalizeBrazilianMobile } from "../lib/phone";
import {
  hashPassword,
  needsRehash,
  verifyPassword,
} from "../lib/password-hash";
import { hashPhone } from "../lib/phone-crypto";

// Roda contra um Postgres descartável (migrations aplicadas). Cada teste
// usa celulares únicos e limpa o que criou no fim.

async function rejects(
  promise: Promise<unknown>,
  errorClass: new (...args: never[]) => Error,
) {
  await assert.rejects(promise, error => error instanceof errorClass);
}

async function main() {
  // --- normalização -------------------------------------------------------
  const expected = "+5511912345678";
  for (const input of [
    "11912345678",
    "(11) 91234-5678",
    "+55 11 91234-5678",
    "5511912345678",
  ]) {
    assert.equal(normalizeBrazilianMobile(input), expected, input);
  }
  for (const input of ["1134567890", "0112345678", "9123", "abc", "119123456789"]) {
    assert.equal(normalizeBrazilianMobile(input), null, input);
  }
  assert.equal(maskPhone(expected), "(11) 9****-5678");

  // --- senha: salt único, verificação, rehash ----------------------------
  const a = await hashPassword("senha-de-teste");
  const b = await hashPassword("senha-de-teste");
  assert.notEqual(a, b, "salt precisa ser único por senha");
  assert.ok(await verifyPassword("senha-de-teste", a));
  assert.ok(!(await verifyPassword("outra", a)));
  assert.ok(!needsRehash(a));
  assert.ok(needsRehash(a.replace("$32768$", "$16384$")));

  // --- cadastro ----------------------------------------------------------
  const phone = "+5511987650001";
  const hash = hashPhone(phone);
  await prisma.user.deleteMany({ where: { phoneHash: hash } });

  const user = await registerWithPhone({
    name: "Teste Celular",
    phone,
    preferredSide: "LEFT",
    password: "senha-forte-123",
  });
  try {
    assert.equal(user.role, "STUDENT");
    assert.equal(user.emailHash, null);
    assert.equal(user.googleId, null);
    assert.ok(user.privacyAcceptedAt);
    assert.ok(!user.phoneEncrypted?.includes("987650001"));
    assert.ok(!user.passwordHash?.includes("senha-forte"));

    const profile = await toUserProfile(user);
    assert.equal(profile.phone, "(11) 9****-0001");
    assert.equal(profile.email, null);
    assert.equal(profile.hasPassword, true);

    await rejects(
      registerWithPhone({
        name: "Duplicada",
        phone,
        preferredSide: "RIGHT",
        password: "senha-forte-123",
      }),
      PhoneAlreadyRegisteredError,
    );

    // --- login ----------------------------------------------------------
    const logged = await loginWithPhone(phone, "senha-forte-123");
    assert.equal(logged.id, user.id);
    await rejects(loginWithPhone(phone, "errada"), InvalidCredentialsError);
    await rejects(
      loginWithPhone("+5511987659999", "qualquer-coisa"),
      InvalidCredentialsError,
    );

    // --- bloqueio -------------------------------------------------------
    // Uma senha errada já foi contada acima: com mais 4 chega a 5 e bloqueia.
    for (let i = 0; i < 4; i++) {
      await rejects(loginWithPhone(phone, "errada"), InvalidCredentialsError);
    }
    await rejects(loginWithPhone(phone, "senha-forte-123"), AccountLockedError);

    await prisma.user.update({
      where: { id: user.id },
      data: { lockedUntil: new Date(Date.now() - 1000) },
    });
    const afterLock = await loginWithPhone(phone, "senha-forte-123");
    assert.equal(afterLock.failedLoginCount, 0);
    assert.equal(afterLock.lockedUntil, null);

    // --- sessão de conta por celular renova -----------------------------
    const tokens = await issueSession(user);
    const refreshed = await refreshSession(tokens.refreshToken);
    assert.equal(refreshed.user.role, "STUDENT");

    // --- trocar senha derruba as outras sessões -------------------------
    const first = await issueSession(user);
    const second = await issueSession(user);
    const keepId = (
      await prisma.session.findMany({ where: { userId: user.id } })
    ).at(-1)!.id;
    await rejects(
      changePassword(user.id, keepId, "errada", "nova-senha-123"),
      InvalidCredentialsError,
    );
    await changePassword(user.id, keepId, "senha-forte-123", "nova-senha-123");
    const remaining = await prisma.session.findMany({
      where: { userId: user.id },
    });
    assert.deepEqual(
      remaining.map(session => session.id),
      [keepId],
    );
    void first;
    void second;
    await loginWithPhone(phone, "nova-senha-123");
    await rejects(
      loginWithPhone(phone, "senha-forte-123"),
      InvalidCredentialsError,
    );

    // --- reset pelo admin -----------------------------------------------
    await issueSession(user);
    const temp = await adminResetPassword(user.id);
    assert.equal(temp.length, 12);
    assert.equal(await prisma.session.count({ where: { userId: user.id } }), 0);
    const reset = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    assert.equal(reset.mustChangePassword, true);
    await rejects(loginWithPhone(phone, "nova-senha-123"), InvalidCredentialsError);
    const withTemp = await loginWithPhone(phone, temp);
    assert.equal((await toUserProfile(withTemp)).mustChangePassword, true);

    // --- conta Google não tem senha pra trocar/resetar ------------------
    const google = await prisma.user.create({
      data: {
        googleId: "test-phone-auth-google",
        emailHash: "test-phone-auth-hash",
        emailEncrypted: "x",
        name: "Google",
      },
    });
    try {
      await rejects(adminResetPassword(google.id), NoPasswordError);
    } finally {
      await prisma.user.delete({ where: { id: google.id } });
    }

    // --- constraints do banco -------------------------------------------
    await assert.rejects(
      prisma.user.create({ data: { name: "Sem login" } }),
      "usuário sem Google nem celular+senha deve ser recusado",
    );
    await assert.rejects(
      prisma.user.create({
        data: {
          name: "Meio celular",
          phoneHash: "x",
          passwordHash: "y",
        },
      }),
      "phoneHash sem phoneEncrypted deve ser recusado",
    );
  } finally {
    await prisma.user.deleteMany({ where: { phoneHash: hash } });
  }

  console.log("test-phone-auth: ok");
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
