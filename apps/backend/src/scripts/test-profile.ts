import assert from "node:assert/strict";
import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { upsertUserFromGoogle } from "../lib/auth-service";
import { searchUsers } from "../controllers/user.controller";

// Teste manual contra o banco de dev (`npx tsx src/scripts/test-profile.ts`
// dentro do container do backend): o login do Google não troca a foto
// enviada pelo usuário, e a busca da aba Senhas só traz conta com senha.
async function main() {
  const stamp = Date.now();
  const ids: number[] = [];
  try {
    const google = {
      googleId: `test-profile-${stamp}`,
      email: `test-profile-${stamp}@example.com`,
      name: "Foto Teste",
      photoUrl: "https://google.example/a.jpg",
    };
    const user = await upsertUserFromGoogle(google);
    ids.push(user.id);
    assert.equal(user.photoUrl, "https://google.example/a.jpg");

    // Sem foto enviada: o login atualiza pela do Google.
    const again = await upsertUserFromGoogle({
      ...google,
      photoUrl: "https://google.example/b.jpg",
    });
    assert.equal(again.photoUrl, "https://google.example/b.jpg");
    console.log("Sem foto enviada, o Google atualiza: ok");

    // Com foto enviada: o Google não sobrescreve.
    await prisma.user.update({
      where: { id: user.id },
      data: {
        photoUrl: "https://bucket.example/avatars/x.jpg",
        photoUploaded: true,
      },
    });
    const kept = await upsertUserFromGoogle({
      ...google,
      photoUrl: "https://google.example/c.jpg",
    });
    assert.equal(kept.photoUrl, "https://bucket.example/avatars/x.jpg");
    console.log("Foto enviada prevalece sobre a do Google: ok");

    // Aba Senhas: acha conta com senha, ignora Google e convidado.
    const withPassword = await prisma.user.create({
      data: {
        name: `Zz Senha ${stamp}`,
        phoneHash: `h-${stamp}`,
        phoneEncrypted: "x",
        passwordHash: "x",
      },
    });
    const guest = await prisma.user.create({
      data: { name: `Zz Convidado ${stamp}`, isGuest: true },
    });
    ids.push(withPassword.id, guest.id);
    await prisma.user.update({
      where: { id: user.id },
      data: { name: `Zz Google ${stamp}` },
    });

    let body: unknown;
    const res = {
      json: (b: unknown) => (body = b),
      status: () => res,
    } as unknown as Response;
    await searchUsers({ query: { search: `Zz` } } as unknown as Request, res);
    const names = (body as { name: string }[]).map(u => u.name);
    assert.deepEqual(names, [`Zz Senha ${stamp}`]);
    console.log("Busca da aba Senhas só traz conta com senha: ok");
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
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
