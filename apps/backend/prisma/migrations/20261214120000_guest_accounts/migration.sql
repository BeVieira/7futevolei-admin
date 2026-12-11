-- Convidado: pessoa com acordo com o CT que não usa o sistema. É uma conta
-- (`User`) criada só pelo admin, com um apelido no `name` e sem nenhuma
-- credencial, então não loga, não recebe aviso e não entra na cobrança.
ALTER TABLE "User" ADD COLUMN "isGuest" BOOLEAN NOT NULL DEFAULT false;

-- Todo usuário tem um jeito de logar (Google ou celular + senha), exceto o
-- excluído e o convidado.
ALTER TABLE "User" DROP CONSTRAINT "User_login_method_check";

-- Convidados criados à mão antes desta migration usavam um googleId fictício
-- ("guest-...") só pra passar no CHECK de login. Viram convidado de verdade.
UPDATE "User" SET "isGuest" = true, "googleId" = NULL
WHERE "googleId" LIKE 'guest-%';

ALTER TABLE "User" ADD CONSTRAINT "User_login_method_check"
  CHECK (
    "googleId" IS NOT NULL
    OR ("phoneHash" IS NOT NULL AND "passwordHash" IS NOT NULL)
    OR "deletedAt" IS NOT NULL
    OR "isGuest"
  );

-- E o convidado nunca tem credencial nem dado de contato.
ALTER TABLE "User" ADD CONSTRAINT "User_guest_no_credentials_check"
  CHECK (
    NOT "isGuest"
    OR (
      "googleId" IS NULL
      AND "emailHash" IS NULL
      AND "phoneHash" IS NULL
      AND "passwordHash" IS NULL
    )
  );
