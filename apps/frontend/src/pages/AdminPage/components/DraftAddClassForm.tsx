import { FormEvent, useState } from "react";
import { Button } from "@components";
import { CLASS_LEVELS, ClassLevel } from "@domain";
import { addOneHour } from "@utils";

type Props = {
  // Prefixo dos `name` dos radios — único por formulário na tela.
  formId: string;
  // Com `startTime`, a turma entra nesse horário (só escolhe o nível); sem,
  // o admin escolhe o horário também (horário novo — ou um que já existe,
  // aí a turma entra nele).
  startTime?: string;
  onSubmit: (startTime: string, classLevel: ClassLevel) => void;
  onClose: () => void;
};

export function DraftAddClassForm({
  formId,
  startTime: fixedStartTime,
  onSubmit,
  onClose,
}: Props) {
  const [startTime, setStartTime] = useState(fixedStartTime ?? "06:00");
  const [classLevel, setClassLevel] = useState<ClassLevel>("Iniciante");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSubmit(startTime, classLevel);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-md bg-background p-3"
    >
      {!fixedStartTime && (
        <div className="flex items-center gap-2">
          <input
            type="time"
            required
            value={startTime}
            onChange={e => setStartTime(e.target.value)}
            aria-label="Início do horário"
            className="field text-base"
          />
          <span className="num whitespace-nowrap text-sm text-muted">
            até {addOneHour(startTime)}
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {CLASS_LEVELS.map(option => (
          <label key={option} className="option">
            <input
              type="radio"
              name={`${formId}-level`}
              value={option}
              checked={classLevel === option}
              onChange={() => setClassLevel(option)}
            />
            {option}
          </label>
        ))}
      </div>

      <div className="flex gap-2">
        <Button type="submit">Adicionar turma</Button>
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
