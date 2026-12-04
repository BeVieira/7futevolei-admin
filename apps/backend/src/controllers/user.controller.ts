import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { toUserProfile } from "../lib/auth-service";
import { updateMyProfileSchema } from "../schemas/user.schema";

// O próprio usuário editando o perfil: nome exibido e/ou lado preferido
// (o lado em que ele é inscrito em toda turma).
// Como as listas fazem join com `User.name`, a troca de nome aparece em
// todas as turmas, inclusive as passadas.
export async function updateMyProfile(req: Request, res: Response) {
  const result = updateMyProfileSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  const user = await prisma.user.update({
    where: { id: res.locals.user.id },
    data: {
      name: result.data.name,
      preferredSide: result.data.preferredSide,
    },
  });

  res.json(toUserProfile(user));
}
