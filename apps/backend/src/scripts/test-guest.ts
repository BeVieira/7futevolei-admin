import assert from "node:assert/strict";
import { prisma } from "../lib/prisma";
import { enrollInTimeSlot } from "../lib/enrollment-service";

// Teste manual contra o banco de dev (`npx tsx src/scripts/test-guest.ts`
// dentro do container do backend): convidado é uma conta sem credencial que
// se inscreve como qualquer outra. Apaga tudo no fim.
async function main() {
  const intermediario = await prisma.level.findUniqueOrThrow({
    where: { name: "Intermediário" },
  });
  const timeSlot = await prisma.timeSlot.create({
    data: {
      date: new Date("2099-01-02T00:00:00.000Z"),
      startTime: "09:00",
      endTime: "10:00",
      courts: { create: [{ levelId: intermediario.id, capacity: 8 }] },
    },
  });
  const userIds: number[] = [];

  try {
    const comNivel = await prisma.user.create({
      data: {
        name: "Vivi M",
        preferredSide: "LEFT",
        levelId: intermediario.id,
        isGuest: true,
      },
    });
    const semNivel = await prisma.user.create({
      data: { name: "Beto", preferredSide: "RIGHT", isGuest: true },
    });
    userIds.push(comNivel.id, semNivel.id);
    console.log("Convidado sem credencial é aceito: ok");

    const a = await enrollInTimeSlot(timeSlot.id, { userId: comNivel.id });
    assert.equal(a.enrollment.status, "CONFIRMED");
    assert.equal(a.enrollment.side, "LEFT");
    const b = await enrollInTimeSlot(timeSlot.id, { userId: semNivel.id });
    assert.equal(b.enrollment.status, "AWAITING_LEVEL");
    console.log("Convidado se inscreve (com e sem nível): ok");

    // Convidado nunca tem credencial: o banco recusa.
    for (const credentials of [
      { googleId: `test-guest-${Date.now()}` },
      { emailHash: `test-guest-${Date.now()}`, emailEncrypted: "x" },
      { phoneHash: `test-guest-${Date.now()}`, phoneEncrypted: "x" },
      { passwordHash: "x" },
    ]) {
      await assert.rejects(
        prisma.user.create({
          data: { name: "Com login", isGuest: true, ...credentials },
        }),
        /User_guest_no_credentials_check|User_login_method_check|check/i,
      );
    }
    console.log("Convidado com credencial é recusado: ok");

    // Quem não é convidado continua precisando de um jeito de logar.
    await assert.rejects(prisma.user.create({ data: { name: "Sem login" } }));
    console.log("Conta comum sem login é recusada: ok");
  } finally {
    await prisma.timeSlot.delete({ where: { id: timeSlot.id } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
