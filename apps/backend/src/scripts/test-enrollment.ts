import { prisma } from "../lib/prisma";
import { enrollStudent } from "../lib/enrollment-service";

// Inscreve 3 alunos (criados na hora) num lado de 2 vagas: os 2 primeiros
// confirmam, o 3º vai pra lista de espera.
async function main() {
  const classSession = await prisma.classSession.create({
    data: {
      date: new Date(),
      startTime: "09:00",
      endTime: "10:00",
      classLevel: "Teste",
      capacity: 4, // 2 vagas por lado
    },
  });

  const names = ["Ana", "Bruno", "Carla"];
  const users = [];

  try {
    for (const name of names) {
      const user = await prisma.user.create({
        data: {
          googleId: `test-enrollment-${name}`,
          emailHash: `test-enrollment-${name}`,
          emailEncrypted: "x",
          name,
          preferredSide: "LEFT",
        },
      });
      users.push(user);

      const result = await enrollStudent(classSession.id, { userId: user.id });
      console.log(`${name}: ${result.enrollment.status}`);
    }
  } finally {
    await prisma.classSession.delete({ where: { id: classSession.id } });
    await prisma.user.deleteMany({
      where: { id: { in: users.map(user => user.id) } },
    });
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
