type Props = {
  label: string;
  names: string[];
  capacity: number;
};

// Até esse tanto de vagas livres, uma linha tracejada por vaga (dá pra ver
// a quadra "enchendo"); mais que isso (horário com várias quadras), uma
// linha só com a contagem.
const MAX_FREE_ROWS = 4;

// Uma metade da quadra (somando as quadras do horário): o lado, a lotação
// dele e os nomes na ordem da fila.
export function SideSlots({ label, names, capacity }: Props) {
  const filled = names.slice(0, capacity);
  const free = Math.max(capacity - filled.length, 0);
  return (
    <div className="flex min-w-0 flex-col gap-1.5 p-2.5">
      <p className="flex items-baseline justify-between gap-2 px-0.5 text-xs">
        <span className="font-semibold text-accent-ink">{label}</span>
        <span className="num text-muted">
          {filled.length}/{capacity}
        </span>
      </p>
      <div className="flex flex-col gap-1.5">
        {filled.map((studentName, i) => (
          <div
            key={i}
            className="break-words rounded bg-card px-2.5 py-1.5 text-sm font-medium leading-snug text-ink"
          >
            {studentName}
          </div>
        ))}
        {free > MAX_FREE_ROWS ? (
          <div className="num rounded border border-dashed border-accent-light px-2.5 py-1.5 text-sm leading-snug text-muted">
            {free} vagas livres
          </div>
        ) : (
          Array.from({ length: free }, (_, i) => (
            <div
              key={`free-${i}`}
              className="rounded border border-dashed border-accent-light px-2.5 py-1.5 text-sm leading-snug text-muted"
            >
              vaga livre
            </div>
          ))
        )}
      </div>
    </div>
  );
}
