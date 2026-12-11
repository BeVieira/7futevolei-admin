import { InputHTMLAttributes, useState } from "react";
import { EyeIcon } from "@assets";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

// Campo de senha com o botão (ícone de olho) pra ver o que está sendo digitado. Aceita as
// mesmas props de um `<input>` (menos `type`, que é do próprio campo).
export function PasswordInput({ style, ...props }: Props) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? "text" : "password"}
        style={{ ...style, paddingRight: "2.75rem" }}
      />
      <button
        type="button"
        onClick={() => setVisible(v => !v)}
        aria-pressed={visible}
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        className="absolute inset-y-0 right-1 flex w-10 items-center justify-center text-muted hover:text-ink"
      >
        <EyeIcon crossed={visible} className="h-5 w-5" />
      </button>
    </div>
  );
}
