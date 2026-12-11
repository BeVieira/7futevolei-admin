// Celular brasileiro: o que o aluno digita ("(11) 91234-5678", "+55 11
// 91234-5678", "11912345678") vira sempre o mesmo texto E.164
// ("+5511912345678") antes de hashear/cifrar — é isso que faz o mesmo número
// ser a mesma conta, não importa a máscara digitada.

// DDD: dois dígitos, sem zero à esquerda. Celular: nove dígitos começando
// em 9 (telefone fixo não serve: o número é o contato do WhatsApp).
const BR_MOBILE = /^[1-9][1-9]9\d{8}$/;

// `null` se não for um celular brasileiro com DDD.
export function normalizeBrazilianMobile(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("55")) {
    digits = digits.slice(2);
  }
  return BR_MOBILE.test(digits) ? `+55${digits}` : null;
}

// "(11) 9****-5678": o suficiente pra reconhecer o número sem expô-lo inteiro
// (telas do admin e perfil). Recebe o E.164.
export function maskPhone(e164: string): string {
  const national = e164.replace(/^\+55/, "");
  return `(${national.slice(0, 2)}) 9****-${national.slice(-4)}`;
}
