import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { hashGuestDeviceToken } from "../lib/enrollment-service";
import { claimGuestsForUser } from "../lib/guest-merge-service";
import { guestDeviceTokensSchema } from "../schemas/guest.schema";

// Os convidados deste aparelho (pelos códigos guardados no navegador): o
// nome, o nível e quantas inscrições têm. É o que o app mostra pra quem
// acabou de logar oferecendo juntar ao perfil. Os códigos são segredos do
// aparelho, então devolver o nome não expõe ninguém.
export async function lookupDeviceGuests(req: Request, res: Response) {
  const result = guestDeviceTokensSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  const guests = await prisma.guest.findMany({
    where: {
      deviceTokenHash: {
        in: result.data.deviceTokens.map(hashGuestDeviceToken),
      },
    },
    include: { _count: { select: { enrollments: true } } },
    orderBy: { updatedAt: "desc" },
  });

  res.json(
    guests.map(guest => ({
      name: guest.name,
      level: guest.level,
      enrollmentsCount: guest._count.enrollments,
    })),
  );
}

// O usuário logado assume os convidados deste aparelho: as inscrições, o
// nível e o lado passam pra conta (ver `mergeGuestInto`).
export async function claimDeviceGuests(req: Request, res: Response) {
  const result = guestDeviceTokensSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  res.json(
    await claimGuestsForUser(
      res.locals.user.id,
      result.data.deviceTokens.map(hashGuestDeviceToken),
    ),
  );
}
