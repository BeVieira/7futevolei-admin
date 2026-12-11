import { z } from "zod";
import { normalizeBrazilianMobile } from "../lib/phone";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "../lib/auth-service";

// Corpo (form-urlencoded) que o Google posta no `login_uri` no fluxo de
// redirect. Outros campos que ele manda (`g_csrf_token`, `select_by`, ...)
// são ignorados — a proteção do callback é o `nonce` (ver login-nonce.ts).
export const googleRedirectLoginSchema = z.object({
  credential: z.string().min(1),
});

// Aceita qualquer máscara ("(11) 91234-5678", "+55 11 91234-5678") e entrega
// o número em E.164 (ver lib/phone.ts).
const phoneSchema = z
  .string()
  .max(30)
  .transform((value, ctx) => {
    const phone = normalizeBrazilianMobile(value);
    if (!phone) {
      ctx.addIssue({
        code: "custom",
        message: "Informe um celular com DDD, ex.: (11) 91234-5678",
      });
      return z.NEVER;
    }
    return phone;
  });

// Sem regra de composição (maiúscula, símbolo...): só tamanho. Espaços nas
// pontas fazem parte da senha, então nada de `trim`.
const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `A senha precisa ter ao menos ${PASSWORD_MIN_LENGTH} caracteres`)
  .max(PASSWORD_MAX_LENGTH, `A senha pode ter no máximo ${PASSWORD_MAX_LENGTH} caracteres`);

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: phoneSchema,
  preferredSide: z.enum(["LEFT", "RIGHT"]),
  password: newPasswordSchema,
  // Aceite do aviso de privacidade (LGPD art. 9): sem isso não cadastra.
  acceptPrivacyNotice: z.literal(true),
});

// Na entrada não se valida o tamanho mínimo: senha antiga ou provisória
// precisa poder ser digitada; só limita o máximo (evita scrypt de megabytes).
export const loginWithPhoneSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

// Quem tem senha confirma com ela; conta Google não manda nada.
export const deleteAccountSchema = z.object({
  password: z.string().max(PASSWORD_MAX_LENGTH).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: newPasswordSchema,
});
