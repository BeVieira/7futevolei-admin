import { CLASS_LEVELS, ClassLevel, aulaService } from "@domain";

type Props = {
  id: string;
  label: string;
  value: ClassLevel;
  onChange: (level: ClassLevel) => void;
  disabled?: boolean;
};

// Nível de uma turma — toda turma é exclusiva de um nível. Select em vez de
// botões: um horário pode ter até 8 turmas, e uma linha por turma cabe no
// celular.
export function CourtLevelSelect({
  id,
  label,
  value,
  onChange,
  disabled = false,
}: Props) {
  return (
    <label htmlFor={id} className="flex min-w-0 flex-1 items-center gap-2">
      <span className="num whitespace-nowrap text-sm font-medium text-ink">
        {label}
      </span>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={e => {
          if (aulaService.isClassLevel(e.target.value)) {
            onChange(e.target.value);
          }
        }}
        className="field min-w-0 flex-1 text-base"
      >
        {CLASS_LEVELS.map(level => (
          <option key={level} value={level}>
            {level}
          </option>
        ))}
      </select>
    </label>
  );
}
