import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { levelSelect, serializeLevel } from "../lib/levels";

// "Minhas aulas": as inscrições do usuário logado, pela sessão.
// `enrollment.classLevel` é o nível da turma da inscrição (`{ id, name }`,
// nulo enquanto aguarda nível); `court`, a turma em que ele está confirmado.
export async function listMyEnrollments(_req: Request, res: Response) {
  const enrollments = await prisma.enrollment.findMany({
    where: { userId: res.locals.user.id },
    include: {
      timeSlot: true,
      level: levelSelect,
      court: { include: { level: levelSelect } },
      receipt: true,
    },
    orderBy: [
      { timeSlot: { date: "desc" } },
      { timeSlot: { startTime: "asc" } },
    ],
  });

  res.json(
    enrollments.map(e => ({
      enrollment: {
        id: e.id,
        side: e.side,
        status: e.status,
        classLevel: serializeLevel(e.level),
        createdAt: e.createdAt,
      },
      timeSlot: {
        id: e.timeSlot.id,
        date: e.timeSlot.date,
        startTime: e.timeSlot.startTime,
        endTime: e.timeSlot.endTime,
      },
      court: e.court
        ? { id: e.court.id, classLevel: serializeLevel(e.court.level) }
        : null,
      receipt: e.receipt
        ? {
            id: e.receipt.id,
            status: e.receipt.status,
            adminComment: e.receipt.adminComment,
            filePath: e.receipt.filePath,
          }
        : null,
    })),
  );
}
