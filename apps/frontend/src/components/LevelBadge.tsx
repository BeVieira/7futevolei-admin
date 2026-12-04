import { ClassLevel } from "@domain";

type Props = {
  level: ClassLevel | null;
  // Texto quando não há nível ("sem nível" — pede atenção do admin).
  emptyLabel?: string;
};

// Etiqueta de nível de um aluno. Sem nível fica no tom de aviso: é o que o
// admin ainda precisa resolver.
export function LevelBadge({ level, emptyLabel = "sem nível" }: Props) {
  return (
    <span
      className={`flex-none whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${
        level
          ? "bg-accent-soft text-accent-ink"
          : "border border-warning-border bg-warning-bg text-warning-ink"
      }`}
    >
      {level ?? emptyLabel}
    </span>
  );
}
