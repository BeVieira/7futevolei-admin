import { SideSlots } from "./SideSlots";
import { TimeSlotSummary, aulaService, useGetLevels } from "@domain";

type Props = {
  timeSlot: TimeSlotSummary;
  // Turma do usuário logado, pra destacar "Sua turma".
  myCourtId: number | null;
};

// As turmas de um horário, por nível: cada turma com quem joga de cada lado
// e quantos esperam vaga naquele nível — é aqui que o aluno vê com quem vai
// treinar. No celular, uma turma embaixo da outra; a partir de `sm`, lado a
// lado com 18rem cada (o card cresce até esse tamanho e as turmas quebram
// linha se não couberem).
export function CourtLineups({ timeSlot, myCourtId }: Props) {
  const { data: levels = [] } = useGetLevels();
  // Pro aluno a turma é o nível (número só se o nível se repete).
  const turmaLabels = aulaService.turmaLabelsOf(
    timeSlot.lineups.map(l => ({ id: l.courtId, classLevel: l.classLevel })),
  );
  return (
    <div className="flex flex-col gap-x-4 gap-y-3 sm:flex-row sm:flex-wrap sm:items-start">
      {aulaService.sortLineupsByLevel(timeSlot.lineups, levels).map(lineup => {
        const mine = lineup.courtId === myCourtId;
        const label = turmaLabels.get(lineup.courtId) ?? lineup.classLevel.name;
        const sideCapacity = Math.floor(lineup.capacity / 2);
        return (
          <section
            key={lineup.courtId}
            aria-label={`Turma ${label}`}
            className={`flex flex-col gap-1.5 rounded-md sm:w-72 ${
              mine ? "ring-2 ring-accent ring-offset-2 ring-offset-card" : ""
            }`}
          >
            <p className="flex items-center justify-between gap-2 px-0.5 text-sm">
              <span className="flex items-baseline gap-1.5">
                <span className="text-base font-semibold text-ink">
                  {label}
                </span>
                {lineup.waitlistCount > 0 && (
                  <span className="num text-xs text-warning-ink">
                    {lineup.waitlistCount} na espera
                  </span>
                )}
              </span>
              {mine && (
                <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white">
                  Sua turma
                </span>
              )}
            </p>
            {/* Os dois lados lado a lado, a rede (linha branca) no meio. */}
            <div className="grid grid-cols-2 divide-x-2 divide-card overflow-hidden rounded-md bg-accent-soft">
              <SideSlots
                label="Esquerda"
                names={lineup.left}
                capacity={sideCapacity}
              />
              <SideSlots
                label="Direita"
                names={lineup.right}
                capacity={sideCapacity}
              />
            </div>
          </section>
        );
      })}
    </div>
  );
}
