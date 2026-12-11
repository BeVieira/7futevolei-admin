import { prisma } from "../lib/prisma";

// Antes da migration `remove_guest_enrollments`: lista as inscrições de
// convidado em turmas de hoje em diante, pra organização removê-las pelo app
// (isso promove a lista de espera e avisa os alunos) ou avisar as pessoas.
// Só leitura. Roda ANTES de aplicar a migration (depois as colunas não existem).
async function main() {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const guests = await prisma.$queryRaw<
    {
      id: number;
      date: Date;
      startTime: string;
      classLevel: string;
      guestName: string;
      side: string;
      status: string;
      selfEnrolled: boolean;
    }[]
  >`
    SELECT e."id", c."date", c."startTime", c."classLevel", e."guestName",
           e."side", e."status", (e."guestCancelTokenHash" IS NOT NULL) AS "selfEnrolled"
    FROM "Enrollment" e
    JOIN "ClassSession" c ON c."id" = e."classSessionId"
    WHERE e."userId" IS NULL AND c."date" >= ${today}
    ORDER BY c."date", c."startTime", e."createdAt"
  `;

  if (guests.length === 0) {
    console.log("Nenhum convidado em turmas futuras.");
    return;
  }

  console.log(`${guests.length} convidado(s) em turmas futuras:`);
  for (const g of guests) {
    console.log(
      `${g.date.toISOString().slice(0, 10)} ${g.startTime} ${g.classLevel} | ${g.guestName} | ${g.side} ${g.status} | ${g.selfEnrolled ? "se inscreveu sozinho" : "inscrito pelo admin"} (inscrição #${g.id})`,
    );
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
