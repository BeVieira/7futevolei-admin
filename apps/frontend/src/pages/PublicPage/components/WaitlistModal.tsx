import { Button, Modal } from "@components";
import {
  EnrollmentSummary,
  enrollmentService,
  levelService,
  useGetLevels,
} from "@domain";

type Props = {
  waitlist: EnrollmentSummary[];
  loading: boolean;
  onClose: () => void;
  onJoinWaitlist?: () => void;
};

export function WaitlistModal({
  waitlist,
  loading,
  onClose,
  onJoinWaitlist,
}: Props) {
  const { data: levels = [] } = useGetLevels();
  // Os níveis que têm gente esperando, do mais fraco pro mais forte (um
  // nível aposentado com fila continua aparecendo, no fim).
  const waitingLevels = [
    ...new Map(
      waitlist.flatMap(e =>
        e.classLevel ? [[e.classLevel.id, e.classLevel] as const] : [],
      ),
    ).values(),
  ].sort(
    (a, b) =>
      levelService.levelRank(levels, a) - levelService.levelRank(levels, b),
  );

  return (
    <Modal title="Lista de espera" onClose={onClose}>
      {loading && <p className="text-sm text-muted">Carregando...</p>}
      {!loading && waitlist.length === 0 && (
        <p className="text-sm text-muted">Ninguém na lista de espera.</p>
      )}
      {!loading &&
        // Uma fila por nível: a vaga que abre numa turma vai pro primeiro da
        // espera daquele nível (e daquele lado). A ordem é a da fila.
        waitingLevels.map(level => {
          const waiting = waitlist.filter(e => e.classLevel?.id === level.id);
          return (
            <div key={level.id} className="flex flex-col gap-1 pb-2">
              <p className="text-sm font-semibold text-accent-ink">
                {level.name}
              </p>
              <ol className="flex flex-col divide-y divide-rule">
                {waiting.map((enrollment, position) => (
                  <li
                    key={enrollment.id}
                    className="flex items-center gap-3 py-2.5 text-sm"
                  >
                    <span className="num w-5 text-right text-muted">
                      {position + 1}.
                    </span>
                    <span className="flex-1 font-medium text-ink">
                      {enrollment.studentName}
                    </span>
                    <span className="text-xs text-muted">
                      {enrollmentService.sideLabel(enrollment.side)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
      {onJoinWaitlist && (
        <Button className="mt-4 sm:w-full" onClick={onJoinWaitlist}>
          Entrar na lista de espera
        </Button>
      )}
    </Modal>
  );
}
