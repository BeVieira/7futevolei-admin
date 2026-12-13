import assert from "node:assert/strict";
import { prisma } from "../lib/prisma";
import {
  LevelNotAvailableError,
  cancelEnrollment,
  enrollInTimeSlot,
  inSerializableTransaction,
  removeEnrollmentById,
  routeAwaitingEnrollments,
} from "../lib/enrollment-service";
import { addCourtToTimeSlot, updateCourt } from "../lib/time-slot-service";

// Teste manual contra o banco de dev (`npx tsx src/scripts/test-enrollment.ts`
// dentro do container do backend): cria um horário de teste num dia bem no
// futuro, exercita a fila por turma e apaga tudo no fim.
async function main() {
  // Os níveis vêm do seed da migration `levels_table`.
  const levels = new Map(
    (await prisma.level.findMany()).map(level => [level.name, level]),
  );
  const levelOf = (name: string) => {
    const level = levels.get(name);
    assert.ok(level, `nível ${name} não existe`);
    return level;
  };

  const timeSlot = await prisma.timeSlot.create({
    data: {
      date: new Date("2099-01-01T00:00:00.000Z"),
      startTime: "09:00",
      endTime: "10:00",
      // 4 vagas por lado, só Intermediário.
      courts: {
        create: [{ levelId: levelOf("Intermediário").id, capacity: 8 }],
      },
    },
    include: { courts: true },
  });
  const [intermediario] = timeSlot.courts;
  const userIds: number[] = [];

  async function newUser(name: string, level: string | null) {
    const key = `test-enrollment-${userIds.length}-${Date.now()}`;
    const user = await prisma.user.create({
      data: {
        googleId: key,
        emailHash: key,
        emailEncrypted: "x",
        name,
        preferredSide: "RIGHT",
        levelId: level === null ? null : levelOf(level).id,
      },
    });
    userIds.push(user.id);
    return user;
  }

  try {
    // 9 Intermediários da direita: 4 na turma, 5 na espera do nível.
    const statuses = [];
    for (let i = 1; i <= 9; i++) {
      const user = await newUser(`Interm ${i}`, "Intermediário");
      const { enrollment } = await enrollInTimeSlot(timeSlot.id, {
        userId: user.id,
      });
      statuses.push(enrollment.status);
    }
    assert.deepEqual(statuses, [
      ...Array(4).fill("CONFIRMED"),
      ...Array(5).fill("WAITLISTED"),
    ]);
    console.log("Turma cheia → espera do nível: ok");

    // Sem turma do nível no horário: recusa.
    const iniciante = await newUser("Ini", "Iniciante");
    await assert.rejects(
      enrollInTimeSlot(timeSlot.id, { userId: iniciante.id }),
      LevelNotAvailableError,
    );
    console.log("Sem turma do nível: ok");

    // Sem nível: aguardando, não ocupa vaga. Classificado como Avançado A
    // (sem turma Avançado A ainda) continua aguardando; turma Avançado A nova
    // → entra nela.
    const novatoUser = await newUser("Novato", null);
    const { enrollment: novato } = await enrollInTimeSlot(timeSlot.id, {
      userId: novatoUser.id,
    });
    assert.equal(novato.status, "AWAITING_LEVEL");
    await inSerializableTransaction(async tx => {
      await tx.user.update({
        where: { id: novatoUser.id },
        data: { levelId: levelOf("Avançado A").id },
      });
      await routeAwaitingEnrollments(
        tx,
        { userId: novatoUser.id },
        levelOf("Avançado A"),
      );
    });
    assert.equal(
      (await prisma.enrollment.findUniqueOrThrow({ where: { id: novato.id } }))
        .status,
      "AWAITING_LEVEL",
    );
    const avancado = await addCourtToTimeSlot(
      timeSlot.id,
      levelOf("Avançado A").id,
    );
    const novatoDepois = await prisma.enrollment.findUniqueOrThrow({
      where: { id: novato.id },
    });
    assert.equal(novatoDepois.status, "CONFIRMED");
    assert.equal(novatoDepois.courtId, avancado.id);
    console.log("Aguardando nível → turma ao classificar: ok");

    // Saiu um Intermediário confirmado: sobe o Intermediário mais antigo da
    // espera.
    const confirmed = await prisma.enrollment.findMany({
      where: { courtId: intermediario.id, status: "CONFIRMED" },
      orderBy: { createdAt: "asc" },
    });
    const waitlist = await prisma.enrollment.findMany({
      where: { timeSlotId: timeSlot.id, status: "WAITLISTED" },
      orderBy: { createdAt: "asc" },
    });
    await removeEnrollmentById(timeSlot.id, confirmed[0].id);
    const promoted = await prisma.enrollment.findUniqueOrThrow({
      where: { id: waitlist[0].id },
    });
    assert.equal(promoted.status, "CONFIRMED");
    assert.equal(promoted.courtId, intermediario.id);
    console.log("Promoção por nível: ok");

    // Menos vagas: os últimos a entrar na turma voltam pra espera.
    await updateCourt(intermediario.id, { capacity: 6 });
    assert.equal(
      await prisma.enrollment.count({
        where: {
          courtId: intermediario.id,
          status: "CONFIRMED",
          side: "RIGHT",
        },
      }),
      3,
    );
    console.log("Capacidade menor → espera: ok");

    // Cancelamento pelo próprio aluno.
    await cancelEnrollment(timeSlot.id, { userId: novatoUser.id });
    console.log("Cancelamento do aluno: ok");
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
