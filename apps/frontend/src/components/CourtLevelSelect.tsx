import { Level, levelService, useGetLevels } from "@domain";

type Props = {
  id: string;
  label: string;
  value: Level;
  onChange: (level: Level) => void;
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
  const { data: levels = [] } = useGetLevels();
  // Turma de um nível já aposentado: ele continua aparecendo selecionado,
  // mesmo fora da lista de níveis ativos.
  const options = levels.some(level => level.id === value.id)
    ? levels
    : [value, ...levels];

  return (
    <label htmlFor={id} className="flex min-w-0 flex-1 items-center gap-2">
      <span className="num whitespace-nowrap text-sm font-medium text-ink">
        {label}
      </span>
      <select
        id={id}
        value={value.id}
        disabled={disabled}
        onChange={e => {
          const level = levelService.findLevelById(options, e.target.value);
          if (level) onChange(level);
        }}
        className="field min-w-0 flex-1 text-base"
      >
        {options.map(level => (
          <option key={level.id} value={level.id}>
            {level.name}
          </option>
        ))}
      </select>
    </label>
  );
}
