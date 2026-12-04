import { FormEvent, useState } from "react";
import { Button } from "@components";
import { addOneHour } from "@utils";

type Props = {
  // Horários que já estão no rascunho — o mesmo início não pode repetir.
  takenStartTimes: string[];
  onSubmit: (startTime: string) => void;
  onClose: () => void;
};

// Horário novo no rascunho: só o início. Ele nasce com uma turma
// Iniciante — mais turmas e os níveis o admin ajusta no próprio horário.
export function DraftAddTimeSlotForm({
  takenStartTimes,
  onSubmit,
  onClose,
}: Props) {
  // Começa quando o último horário do rascunho termina (aulas de 1h em
  // sequência).
  const [startTime, setStartTime] = useState(() => {
    const last = [...takenStartTimes].sort().pop();
    return last ? addOneHour(last) : "06:00";
  });
  const taken = takenStartTimes.includes(startTime);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (taken) return;
    onSubmit(startTime);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-md bg-background p-3"
    >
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
      {taken && (
        <p className="text-sm text-negative">
          Esse horário já está no rascunho — acrescente turmas nele.
        </p>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={taken}>
          Adicionar horário
        </Button>
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
