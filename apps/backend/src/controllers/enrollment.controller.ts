import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { hashGuestDeviceToken } from "../lib/enrollment-service";
import { guestLookupSchema } from "../schemas/time-slot.schema";

// "Minhas aulas": as inscrições do usuário logado, pela sessão.
// `enrollment.classLevel` é o nível da turma da inscrição (nulo enquanto
// aguarda nível); `court`, a turma em que ele está confirmado.
export async function listMyEnrollments(_req: Request, res: Response) {
  const enrollments = await prisma.enrollment.findMany({
    where: { userId: res.locals.user.id },
    include: {
      timeSlot: true,
      court: true,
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
        classLevel: e.classLevel,
        createdAt: e.createdAt,
      },
      timeSlot: {
        id: e.timeSlot.id,
        date: e.timeSlot.date,
        startTime: e.timeSlot.startTime,
        endTime: e.timeSlot.endTime,
      },
      court: e.court
        ? { id: e.court.id, classLevel: e.court.classLevel }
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

// Inscrições que o convidado sem conta fez deste aparelho, pelos códigos que
// ele guardou (normalmente um só — o do aparelho; aparelhos de antes dos
// convidados persistentes podem ter vários). Código que não volta na
// resposta não tem mais inscrição nenhuma — o front esquece.
export async function lookupGuestEnrollments(req: Request, res: Response) {
  const result = guestLookupSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  const tokenByHash = new Map(
    result.data.cancelTokens.map(token => [hashGuestDeviceToken(token), token]),
  );

  const enrollments = await prisma.enrollment.findMany({
    where: { guest: { deviceTokenHash: { in: [...tokenByHash.keys()] } } },
    include: { guest: true },
  });

  res.json(
    enrollments.map(e => ({
      cancelToken: tokenByHash.get(e.guest?.deviceTokenHash ?? ""),
      timeSlotId: e.timeSlotId,
      enrollment: {
        id: e.id,
        studentName: e.guest?.name ?? "",
        side: e.side,
        status: e.status,
        classLevel: e.classLevel,
        createdAt: e.createdAt,
      },
    })),
  );
}
