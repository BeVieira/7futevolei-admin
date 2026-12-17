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
  const extraSlotIds: number[] = [];

  // Horário extra de teste (dia próprio, pra não bater no índice único).
  async function newSlot(day: string, courts: [string, number][]) {
    const slot = await prisma.timeSlot.create({
      data: {
        date: new Date(`2099-01-${day}T00:00:00.000Z`),
        startTime: "09:00",
        endTime: "10:00",
        courts: {
          create: courts.map(([name, capacity]) => ({
            levelId: levelOf(name).id,
            capacity,
          })),
        },
      },
      include: { courts: { orderBy: { id: "asc" } } },
    });
    extraSlotIds.push(slot.id);
    return slot;
  }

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

    // Sem nível: aguardando, não ocupa vaga. Classificado como Avançado B
    // (sem turma Avançado B ainda) continua aguardando; turma Avançado B nova
    // → entra nela.
    const novatoUser = await newUser("Novato", null);
    const { enrollment: novato } = await enrollInTimeSlot(timeSlot.id, {
      userId: novatoUser.id,
    });
    assert.equal(novato.status, "AWAITING_LEVEL");
    await inSerializableTransaction(async tx => {
      await tx.user.update({
        where: { id: novatoUser.id },
        data: { levelId: levelOf("Avançado B").id },
      });
      await routeAwaitingEnrollments(
        tx,
        { userId: novatoUser.id },
        levelOf("Avançado B"),
      );
    });
    assert.equal(
      (await prisma.enrollment.findUniqueOrThrow({ where: { id: novato.id } }))
        .status,
      "AWAITING_LEVEL",
    );
    const avancado = await addCourtToTimeSlot(
      timeSlot.id,
      levelOf("Avançado B").id,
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

    // --- Avançado A entra em turma de nível mais fraco ---
    const enrollAs = async (slotId: number, user: { id: number }) =>
      (await enrollInTimeSlot(slotId, { userId: user.id })).enrollment;
    const inicianteLevel = levelOf("Iniciante");
    const avancadoA = levelOf("Avançado A");
    assert.equal(avancadoA.canJoinLowerLevels, true);
    assert.equal(levelOf("Avançado B").canJoinLowerLevels, false);

    // Horário só com turma de Iniciante: o A entra; Intermediário e B não.
    const soIniciante = await newSlot("02", [["Iniciante", 2]]);
    const a0 = await newUser("A zero", "Avançado A");
    const a0Enrollment = await enrollAs(soIniciante.id, a0);
    assert.equal(a0Enrollment.status, "CONFIRMED");
    assert.equal(a0Enrollment.courtId, soIniciante.courts[0].id);
    assert.equal(a0Enrollment.levelId, inicianteLevel.id);
    for (const name of ["Intermediário", "Avançado B"]) {
      await assert.rejects(
        enrollAs(soIniciante.id, await newUser(`${name} fora`, name)),
        LevelNotAvailableError,
      );
    }
    console.log("A entra na turma de baixo; Intermediário e B não: ok");

    // Turmas Iniciante e A (1 vaga por lado): o A prefere a do próprio nível,
    // depois a de baixo, depois espera no próprio nível.
    const iniEA = await newSlot("03", [
      ["Iniciante", 2],
      ["Avançado A", 2],
    ]);
    const [iniCourt, aCourt] = iniEA.courts;
    const a1 = await enrollAs(iniEA.id, await newUser("A um", "Avançado A"));
    assert.equal(a1.courtId, aCourt.id);
    assert.equal(a1.levelId, avancadoA.id);
    const a2User = await newUser("A dois", "Avançado A");
    const a2 = await enrollAs(iniEA.id, a2User);
    assert.equal(a2.courtId, iniCourt.id);
    assert.equal(a2.levelId, inicianteLevel.id);
    const a3User = await newUser("A tres", "Avançado A");
    const a3 = await enrollAs(iniEA.id, a3User);
    assert.equal(a3.status, "WAITLISTED");
    assert.equal(a3.levelId, avancadoA.id);
    const ini1User = await newUser("Ini um", "Iniciante");
    const ini1 = await enrollAs(iniEA.id, ini1User);
    assert.equal(ini1.status, "WAITLISTED");
    assert.equal(ini1.levelId, inicianteLevel.id);
    console.log(
      "Preferência pelo próprio nível, depois baixo, depois espera: ok",
    );

    // Vaga na turma de Iniciante: sobe o Iniciante da espera, não o A.
    await cancelEnrollment(iniEA.id, { userId: a2User.id });
    const statusOf = async (userId: number) =>
      prisma.enrollment.findFirstOrThrow({
        where: { timeSlotId: iniEA.id, userId },
      });
    assert.equal((await statusOf(ini1User.id)).status, "CONFIRMED");
    assert.equal((await statusOf(a3User.id)).status, "WAITLISTED");
    // Outra vaga: sem espera de Iniciante, o A sobe pra turma de baixo.
    await cancelEnrollment(iniEA.id, { userId: ini1User.id });
    const a3After = await statusOf(a3User.id);
    assert.equal(a3After.status, "CONFIRMED");
    assert.equal(a3After.courtId, iniCourt.id);
    assert.equal(a3After.levelId, inicianteLevel.id);
    console.log("Espera do nível de baixo tem prioridade sobre o A: ok");

    // Escolha da turma: o A escolhe a de baixo mesmo com vaga na dele, e
    // sem vaga espera na fila da turma escolhida. Quem não pode, é recusado.
    const escolha = await newSlot("05", [
      ["Iniciante", 2],
      ["Avançado A", 2],
    ]);
    const pick = (user: { id: number }, courtLevelId?: number) =>
      enrollInTimeSlot(escolha.id, { userId: user.id, courtLevelId }).then(
        r => r.enrollment,
      );
    const p1 = await pick(
      await newUser("A escolhe baixo", "Avançado A"),
      inicianteLevel.id,
    );
    assert.equal(p1.courtId, escolha.courts[0].id);
    const p2 = await pick(
      await newUser("A escolhe baixo 2", "Avançado A"),
      inicianteLevel.id,
    );
    assert.equal(p2.status, "WAITLISTED");
    assert.equal(p2.levelId, inicianteLevel.id);
    const p3 = await pick(
      await newUser("A escolhe o dele", "Avançado A"),
      avancadoA.id,
    );
    assert.equal(p3.courtId, escolha.courts[1].id);
    await assert.rejects(
      pick(await newUser("Ini escolhe A", "Iniciante"), avancadoA.id),
      LevelNotAvailableError,
    );
    await assert.rejects(
      pick(
        await newUser("A escolhe B", "Avançado A"),
        levelOf("Avançado B").id,
      ),
      LevelNotAvailableError,
    );
    console.log("Escolha da turma pelo A: ok");

    // Aguardando nível, depois classificado como A: entra na turma de baixo.
    const soInterm = await newSlot("04", [["Intermediário", 2]]);
    const semNivel = await newUser("Sem nivel", null);
    const waiting = await enrollAs(soInterm.id, semNivel);
    assert.equal(waiting.status, "AWAITING_LEVEL");
    await prisma.user.update({
      where: { id: semNivel.id },
      data: { levelId: avancadoA.id },
    });
    await inSerializableTransaction(tx =>
      routeAwaitingEnrollments(tx, { userId: semNivel.id }, avancadoA),
    );
    const routed = await prisma.enrollment.findFirstOrThrow({
      where: { timeSlotId: soInterm.id, userId: semNivel.id },
    });
    assert.equal(routed.status, "CONFIRMED");
    assert.equal(routed.levelId, levelOf("Intermediário").id);
    console.log("Aguardando nível → A na turma de baixo: ok");
  } finally {
    await prisma.timeSlot.deleteMany({ where: { id: { in: extraSlotIds } } });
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
