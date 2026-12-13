import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import {
  NoPasswordError,
  UserNotFoundError,
  adminResetPassword,
  toUserProfile,
} from "../lib/auth-service";
import { maskPhone, normalizeBrazilianMobile } from "../lib/phone";
import { decryptPhone, hashPhone } from "../lib/phone-crypto";
import { deleteReceiptObject, uploadAvatarObject } from "../lib/storage";
import {
  searchUsersQuerySchema,
  updateMyProfileSchema,
  userIdParamSchema,
} from "../schemas/user.schema";

type UserSearchRow = {
  id: number;
  name: string;
  photoUrl: string | null;
  preferredSide: "LEFT" | "RIGHT" | null;
  phoneEncrypted: string | null;
};

// `%` e `_` são curingas no LIKE do Postgres. Escapados aqui (com `!` como
// caractere de escape — evita a ambiguidade de barra invertida entre JS,
// template do Prisma e SQL), o que o admin digita é sempre buscado
// literalmente ("joao_silva" não casa "joaoXsilva").
function escapeLikePattern(value: string): string {
  return value.replace(/[!%_]/g, char => `!${char}`);
}

// Aba "Senhas" do admin: só contas por celular + senha (as que têm senha pra
// redefinir; conta Google não tem e convidado não tem login). Busca por pedaço
// do nome, sem diferenciar maiúsculas, ou pelo celular **inteiro**, em
// qualquer máscara. Até 20 resultados (`LIMIT` literal): a tela mostra uma
// lista curta, e quem não aparece é só digitar mais do nome. SQL cru (em vez
// do `contains` do Prisma) pra controlar o escape dos curingas do LIKE
// explicitamente, sem depender de como o Prisma trata `%`/`_` no termo.
export async function searchUsers(req: Request, res: Response) {
  const result = searchUsersQuerySchema.safeParse(req.query);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  const search = result.data.search;
  const pattern = search ? `%${escapeLikePattern(search)}%` : null;
  // Só tenta como celular o que não tem letra (nome com dígitos não vira
  // busca por número). Qualquer máscara serve.
  const phone =
    search && !/[a-z]/i.test(search) ? normalizeBrazilianMobile(search) : null;
  const phoneHash = phone ? hashPhone(phone) : null;

  const rows = await prisma.$queryRaw<UserSearchRow[]>`
    SELECT "id", "name", "photoUrl", "preferredSide", "phoneEncrypted"
    FROM "User"
    WHERE "deletedAt" IS NULL
      AND "passwordHash" IS NOT NULL
      AND (
        ${pattern}::text IS NULL
        OR "name" ILIKE ${pattern} ESCAPE '!'
        OR "phoneHash" = ${phoneHash}
      )
    ORDER BY "name" ASC
    LIMIT 20
  `;

  // O celular volta só mascarado, pra o admin distinguir homônimos.
  res.json(
    rows.map(({ phoneEncrypted, ...user }) => {
      const decrypted = phoneEncrypted ? decryptPhone(phoneEncrypted) : null;
      return { ...user, phone: decrypted ? maskPhone(decrypted) : null };
    }),
  );
}

// Admin redefine a senha de um aluno que a esqueceu (v1: sem e-mail/SMS).
// A senha provisória só aparece nesta resposta.
export async function resetUserPassword(req: Request, res: Response) {
  const result = userIdParamSchema.safeParse(req.params);

  if (!result.success) {
    res.status(400).json({ error: result.error.flatten() });
    return;
  }

  try {
    const temporaryPassword = await adminResetPassword(result.data.id);
    res.json({ temporaryPassword });
  } catch (error) {
    if (error instanceof UserNotFoundError) {
      res.status(404).json({ error: error.message });
      return;
    }
    if (error instanceof NoPasswordError) {
      res.status(409).json({ error: error.message });
      return;
    }
    throw error;
  }
}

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

  res.json(await toUserProfile(user));
}

// O próprio usuário sobe a foto do perfil (JPG/PNG/WebP, até 2 MB). Vale
// também pra conta Google: enquanto houver foto enviada, o login não a troca
// pela do Google. A foto anterior enviada (se havia) é apagada do bucket.
export async function setMyPhoto(req: Request, res: Response) {
  if (!req.file) {
    res.status(400).json({ error: "Envie a foto no campo 'file'" });
    return;
  }

  const previous = await prisma.user.findUniqueOrThrow({
    where: { id: res.locals.user.id },
    select: { photoUrl: true, photoUploaded: true },
  });

  const photoUrl = await uploadAvatarObject(
    req.file.buffer,
    req.file.mimetype,
    req.file.originalname,
  );
  const user = await prisma.user.update({
    where: { id: res.locals.user.id },
    data: { photoUrl, photoUploaded: true },
  });

  if (previous.photoUploaded && previous.photoUrl) {
    await deleteReceiptObject(previous.photoUrl);
  }

  res.json(await toUserProfile(user));
}

// Tira a foto enviada. Fica sem foto (a inicial do nome); a do Google volta
// no próximo login.
export async function removeMyPhoto(_req: Request, res: Response) {
  const previous = await prisma.user.findUniqueOrThrow({
    where: { id: res.locals.user.id },
    select: { photoUrl: true, photoUploaded: true },
  });

  const user = await prisma.user.update({
    where: { id: res.locals.user.id },
    data: { photoUrl: null, photoUploaded: false },
  });

  if (previous.photoUploaded && previous.photoUrl) {
    await deleteReceiptObject(previous.photoUrl);
  }

  res.json(await toUserProfile(user));
}
