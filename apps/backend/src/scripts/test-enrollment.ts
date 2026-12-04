import assert from "node:assert/strict";
import { prisma } from "../lib/prisma";
import {
  LevelNotAvailableError,
  cancelEnrollment,
  createGuestDeviceToken,
  enrollInTimeSlot,
  inSerializableTransaction,
  removeEnrollmentById,
  routeAwaitingEnrollments,
} from "../lib/enrollment-service";
import { addCourtToTimeSlot, updateCourt } from "../lib/time-slot-service";
import { mergeGuest } from "../lib/guest-merge-service";

// Teste manual contra o banco de dev (`npx tsx src/scripts/test-enrollment.ts`
// dentro do container do backend): cria um horário de teste num dia bem no
// futuro, exercita a fila por turma e apaga tudo no fim.
async function main() {
  const timeSlot = await prisma.timeSlot.create({
    data: {
      date: new Date("2099-01-01T00:00:00.000Z"),
      startTime: "09:00",
      endTime: "10:00",
      // 4 vagas por lado, só Intermediário.
      courts: { create: [{ classLevel: "Intermediário", capacity: 8 }] },
    },
    include: { courts: true },
  });
  const [intermediario] = timeSlot.courts;
  const guestIds: number[] = [];

  async function newGuest(name: string, level: string | null) {
    const guest = await prisma.guest.create({
      data: { name, side: "RIGHT", level },
    });
    guestIds.push(guest.id);
    return guest;
  }

  try {
    // 9 Intermediários da direita: 4 na turma, 5 na espera do nível.
    const statuses = [];
    for (let i = 1; i <= 9; i++) {
      const guest = await newGuest(`Interm ${i}`, "Intermediário");
      const { enrollment } = await enrollInTimeSlot(timeSlot.id, {
        guestId: guest.id,
      });
      statuses.push(enrollment.status);
    }
    assert.deepEqual(statuses, [
      ...Array(4).fill("CONFIRMED"),
      ...Array(5).fill("WAITLISTED"),
    ]);
    console.log("Turma cheia → espera do nível: ok");

    // Sem turma do nível no horário: recusa.
    const iniciante = await newGuest("Ini", "Iniciante");
    await assert.rejects(
      enrollInTimeSlot(timeSlot.id, { guestId: iniciante.id }),
      LevelNotAvailableError,
    );
    console.log("Sem turma do nível: ok");

    // Sem nível: aguardando, não ocupa vaga. Classificado como Avançado
    // (sem turma Avançado ainda) continua aguardando; turma Avançado nova
    // → entra nela.
    const device = createGuestDeviceToken();
    const { enrollment: novato } = await enrollInTimeSlot(timeSlot.id, {
      guestName: "Novato",
      side: "RIGHT",
      deviceTokenHash: device.hash,
    });
    guestIds.push(novato.guestId!);
    assert.equal(novato.status, "AWAITING_LEVEL");
    await inSerializableTransaction(async tx => {
      await tx.guest.update({
        where: { id: novato.guestId! },
        data: { level: "Avançado" },
      });
      await routeAwaitingEnrollments(
        tx,
        { guestId: novato.guestId! },
        "Avançado",
      );
    });
    assert.equal(
      (await prisma.enrollment.findUniqueOrThrow({ where: { id: novato.id } }))
        .status,
      "AWAITING_LEVEL",
    );
    const avancado = await addCourtToTimeSlot(timeSlot.id, "Avançado");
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

    // Juntar convidados: os dois já estão no horário → a inscrição fica.
    const merged = await mergeGuest(guestIds[1], { guestId: guestIds[2] });
    assert.deepEqual(merged, { moved: 0, conflicts: 1 });
    console.log("Juntar convidados (conflito no mesmo horário): ok");

    // Cancelamento pelo código do aparelho.
    await cancelEnrollment(timeSlot.id, { guestDeviceTokenHash: device.hash });
    console.log("Cancelamento do convidado: ok");
  } finally {
    await prisma.timeSlot.delete({ where: { id: timeSlot.id } });
    await prisma.guest.deleteMany({ where: { id: { in: guestIds } } });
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
