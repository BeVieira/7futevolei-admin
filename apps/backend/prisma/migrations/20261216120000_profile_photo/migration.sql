-- Foto de perfil enviada pelo próprio usuário (arquivo no bucket, pasta
-- `avatars/`). Enquanto true, o login com o Google não troca `photoUrl`.
ALTER TABLE "User" ADD COLUMN "photoUploaded" BOOLEAN NOT NULL DEFAULT false;
