import assert from "node:assert/strict";
import { prisma } from "../lib/prisma";
import {
  AccountLockedError,
  InvalidCredentialsError,
  issueSession,
  registerWithPhone,
} from "../lib/auth-service";
import {
  AdminAccountDeletionError,
  DELETED_USER_NAME,
  deleteOwnAccount,
} from "../lib/account-service";
import { enrollInTimeSlot } from "../lib/enrollment-service";
import { runRetention } from "../lib/retention";
import { hashPhone } from "../lib/phone-crypto";

// Roda contra um Postgres descartável (migrations aplicadas).
const DAY = 24 * 60 * 60 * 1000;

async function main() {
  const phone = "+5511987650777";
  await prisma.user.deleteMany({ where: { phoneHash: hashPhone(phone) } });

  const user = await registerWithPhone({
    name: "Quem Vai Sair",
    phone,
    preferredSide: "LEFT",
    password: "senha-forte-123",
  });
  const filler = [];
  const created: { classIds: number[] } = { classIds: [] };

  const iniciante = await prisma.level.findUniqueOrThrow({
    where: { name: "Iniciante" },
  });

  try {
    // Horário futuro com uma turma Iniciante de capacidade 2 (1 vaga por
    // lado): o usuário ocupa a vaga e um segundo aluno espera. Horário
    // passado: histórico.
    await prisma.user.update({
      where: { id: user.id },
      data: { levelId: iniciante.id },
    });
    const future = await prisma.timeSlot.create({
      data: {
        date: new Date(Date.now() + 3 * DAY),
        startTime: "09:00",
        endTime: "10:00",
        courts: { create: [{ levelId: iniciante.id, capacity: 2 }] },
      },
    });
    const past = await prisma.timeSlot.create({
      data: {
        date: new Date(Date.now() - 400 * DAY),
        startTime: "09:00",
        endTime: "10:00",
        courts: { create: [{ levelId: iniciante.id, capacity: 2 }] },
      },
    });
    created.classIds.push(future.id, past.id);

    const waiting = await prisma.user.create({
      data: {
        googleId: "test-deletion-waiting",
        emailHash: "test-deletion-waiting",
        emailEncrypted: "x",
        name: "Esperando",
        preferredSide: "LEFT",
        levelId: iniciante.id,
      },
    });
    filler.push(waiting.id);

    const futureEnrollment = await enrollInTimeSlot(future.id, { userId: user.id });
    assert.equal(futureEnrollment.enrollment.status, "CONFIRMED");
    const queued = await enrollInTimeSlot(future.id, { userId: waiting.id });
    assert.equal(queued.enrollment.status, "WAITLISTED");

    const pastEnrollment = await prisma.enrollment.create({
      data: { timeSlotId: past.id, userId: user.id, side: "LEFT" },
    });
    await prisma.receipt.create({
      data: {
        enrollmentId: pastEnrollment.id,
        filePath: "http://127.0.0.1:9/x/receipts/a.png",
        mimeType: "image/png",
      },
    });
    await prisma.pushSubscription.create({
      data: { endpoint: "https://push.test/abc", p256dh: "p", auth: "a", userId: user.id },
    });
    await issueSession(user);

    // Senha errada não exclui e conta como tentativa.
    await assert.rejects(
      deleteOwnAccount(user.id, "errada"),
      e => e instanceof InvalidCredentialsError,
    );
    await assert.rejects(
      deleteOwnAccount(user.id, undefined),
      e => e instanceof InvalidCredentialsError,
    );
    assert.equal(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).deletedAt,
      null,
    );

    await deleteOwnAccount(user.id, "senha-forte-123");

    const gone = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(gone.name, DELETED_USER_NAME);
    assert.ok(gone.deletedAt);
    for (const field of [
      "googleId", "emailHash", "emailEncrypted", "phoneHash", "phoneEncrypted",
      "passwordHash", "photoUrl", "preferredSide", "levelId", "privacyAcceptedAt",
    ] as const) {
      assert.equal(gone[field], null, field);
    }
    assert.equal(await prisma.session.count({ where: { userId: user.id } }), 0);
    assert.equal(await prisma.pushSubscription.count({ where: { userId: user.id } }), 0);
    assert.equal(await prisma.receipt.count({ where: { enrollmentId: pastEnrollment.id } }), 0);
    // Horário passado fica (histórico anônimo); horário futuro saiu e o próximo subiu.
    assert.ok(await prisma.enrollment.findUnique({ where: { id: pastEnrollment.id } }));
    assert.equal(
      await prisma.enrollment.count({ where: { timeSlotId: future.id, userId: user.id } }),
      0,
    );
    const promoted = await prisma.enrollment.findFirstOrThrow({
      where: { timeSlotId: future.id, userId: waiting.id },
    });
    assert.equal(promoted.status, "CONFIRMED");

    // O celular fica livre pra um novo cadastro.
    const again = await registerWithPhone({
      name: "Voltou",
      phone,
      preferredSide: "RIGHT",
      password: "outra-senha-123",
    });
    filler.push(again.id);
    // Excluir de novo a conta já excluída não funciona.
    await assert.rejects(deleteOwnAccount(user.id, "x"));

    // Admin não exclui por aqui.
    const admin = await prisma.user.create({
      data: {
        googleId: "test-deletion-admin",
        emailHash: "test-deletion-admin",
        emailEncrypted: "x",
        name: "Admin",
        role: "ADMIN",
      },
    });
    filler.push(admin.id);
    await assert.rejects(
      deleteOwnAccount(admin.id, undefined),
      e => e instanceof AdminAccountDeletionError,
    );

    // Bloqueio por tentativas (5 senhas erradas na conta nova).
    for (let i = 0; i < 5; i++) {
      await assert.rejects(deleteOwnAccount(again.id, "errada")).catch(() => {});
    }
    await assert.rejects(
      deleteOwnAccount(again.id, "outra-senha-123"),
      e => e instanceof AccountLockedError,
    );

    // Retenção: comprovante de aula com mais de 365 dias cai, o recente fica.
    const recent = await prisma.enrollment.create({
      data: { timeSlotId: future.id, userId: again.id, side: "RIGHT" },
    });
    const oldEnrollment = await prisma.enrollment.create({
      data: { timeSlotId: past.id, userId: waiting.id, side: "LEFT" },
    });
    for (const id of [recent.id, oldEnrollment.id]) {
      await prisma.receipt.create({
        data: { enrollmentId: id, filePath: "http://127.0.0.1:9/x/receipts/b.png", mimeType: "image/png" },
      });
    }
    const result = await runRetention();
    assert.equal(result.receiptsDeleted, 1);
    assert.equal(await prisma.receipt.count({ where: { enrollmentId: recent.id } }), 1);
    assert.equal(await prisma.receipt.count({ where: { enrollmentId: oldEnrollment.id } }), 0);
    assert.ok(await prisma.enrollment.findUnique({ where: { id: oldEnrollment.id } }));
  } finally {
    await prisma.timeSlot.deleteMany({ where: { id: { in: created.classIds } } });
    await prisma.user.deleteMany({
      where: { OR: [{ id: { in: [user.id, ...filler] } }, { phoneHash: hashPhone(phone) }] },
    });
  }

  console.log("test-account-deletion: ok");
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
