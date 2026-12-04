import { useState } from "react";
import { AdminCourtCard, EnrollmentLabel } from "./AdminCourtCard";
import { AdminEnrollForm } from "./AdminEnrollForm";
import {
  Button,
  CollapsibleSectionHeader,
  CourtLevelSelect,
} from "@components";
import {
  AdminEnrollmentSummary,
  CLASS_LEVELS,
  ClassLevel,
  TimeSlotSummary,
  aulaService,
  useAddCourt,
  useAdminEnrollStudent,
  useDeleteCourt,
  useDeleteTimeSlot,
  useGetTimeSlotAdminDetailById,
  useRemoveEnrollment,
  useSetStudentLevel,
} from "@domain";
import { formatPreviousDayLabel, pluralize } from "@utils";

type Props = {
  timeSlot: TimeSlotSummary;
  collapsed: boolean;
  onToggle: () => void;
};

// Um horário postado, na visão do admin: o horário é o divisor (abre e
// fecha) e as turmas ficam em cards dentro dele. Como a inscrição é no
// horário (o sistema escolhe a turma pelo nível), "Inscrever aluno" vem
// primeiro, no topo; "+ Turma", por último.
export function AdminTimeSlotSection({ timeSlot, collapsed, onToggle }: Props) {
  const totalEnrolled =
    timeSlot.confirmedCount + timeSlot.waitlistCount + timeSlot.awaiting.length;

  return (
    <section className="flex flex-col gap-4">
      <CollapsibleSectionHeader
        label={`${timeSlot.startTime} - ${timeSlot.endTime}`}
        meta={`${pluralize(timeSlot.courts.length, "turma", "turmas")} · ${pluralize(totalEnrolled, "inscrito", "inscritos")}`}
        collapsed={collapsed}
        onToggle={onToggle}
      />
      {!collapsed && <TimeSlotContent timeSlotId={timeSlot.id} />}
    </section>
  );
}

function TimeSlotContent({ timeSlotId }: { timeSlotId: number }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [addingStudent, setAddingStudent] = useState(false);
  const [newCourtLevel, setNewCourtLevel] = useState<ClassLevel>("Iniciante");

  const { data: detail, isLoading } = useGetTimeSlotAdminDetailById(timeSlotId);

  const deleteTimeSlotMutation = useDeleteTimeSlot(timeSlotId);
  const addCourtMutation = useAddCourt(timeSlotId);
  const deleteCourtMutation = useDeleteCourt(timeSlotId);
  const removeEnrollmentMutation = useRemoveEnrollment(timeSlotId);
  const enrollMutation = useAdminEnrollStudent(timeSlotId);
  const setLevelMutation = useSetStudentLevel();

  // O erro da última tentativa não deve reaparecer ao reabrir o formulário.
  function closeEnrollForm() {
    enrollMutation.reset();
    setAddingStudent(false);
  }

  const busy =
    deleteTimeSlotMutation.isPending ||
    addCourtMutation.isPending ||
    deleteCourtMutation.isPending ||
    removeEnrollmentMutation.isPending ||
    setLevelMutation.isPending;

  const error =
    deleteTimeSlotMutation.error ??
    addCourtMutation.error ??
    deleteCourtMutation.error ??
    removeEnrollmentMutation.error ??
    setLevelMutation.error;

  if (isLoading || !detail) {
    return <p className="text-sm text-muted">Carregando...</p>;
  }

  const day = detail.date.slice(0, 10);
  const courts = [...detail.courts].sort((a, b) => a.id - b.id);
  const sideCapacity = aulaService.getSideCapacity(detail.courts);
  const leftCount = detail.confirmed.filter(e => e.side === "LEFT").length;
  const rightCount = detail.confirmed.filter(e => e.side === "RIGHT").length;
  const totalEnrolled =
    detail.confirmedCount + detail.waitlistCount + detail.awaiting.length;
  const canAddCourt = detail.courts.length < aulaService.MAX_COURTS;
  const canRemoveCourt = detail.courts.length > 1;

  function classify(enrollment: AdminEnrollmentSummary, level: ClassLevel) {
    const student =
      enrollment.userId !== null
        ? { kind: "user" as const, id: enrollment.userId }
        : enrollment.guestId !== null
          ? { kind: "guest" as const, id: enrollment.guestId }
          : null;
    if (student) setLevelMutation.mutate({ student, level });
  }

  return (
    <div className="flex flex-col gap-4">
      {/* 1º: inscrever (o sistema escolhe a turma pelo nível) e excluir o
          horário. Nível, vagas e trava ficam no "Editar" de cada turma. */}
      {addingStudent ? (
        <div className="sm:max-w-md">
          <AdminEnrollForm
            formId={`time-slot-${timeSlotId}`}
            sideCapacity={sideCapacity}
            leftCount={leftCount}
            rightCount={rightCount}
            onSubmit={({ enrollee }) =>
              enrollMutation.mutate(enrollee, { onSuccess: closeEnrollForm })
            }
            onClose={closeEnrollForm}
            isPending={enrollMutation.isPending}
            error={enrollMutation.error?.message}
          />
        </div>
      ) : (
        // `flex-wrap` + `ml-auto`: "Excluir horário" fica sempre colado na
        // direita — na mesma linha a partir de `sm`, na linha de baixo no
        // celular (onde o botão ocupa a largura toda).
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setAddingStudent(true)} disabled={busy}>
            Inscrever aluno
          </Button>
          <div className="ml-auto flex items-center">
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              disabled={busy}
              className="text-action text-negative"
            >
              Excluir horário
            </button>
          </div>
        </div>
      )}

      {confirmingDelete && (
        <div className="flex flex-col gap-2 rounded-md bg-negative-bg p-3 sm:max-w-md">
          <p className="text-sm text-negative-ink">
            Excluir o horário das {detail.startTime}? As turmas e as{" "}
            {totalEnrolled} inscrições saem junto, e os alunos com conta são
            avisados.
          </p>
          <div className="flex gap-2">
            <Button
              variant="danger"
              onClick={() => deleteTimeSlotMutation.mutate()}
              disabled={busy}
            >
              Excluir
            </Button>
            <Button
              variant="secondary"
              onClick={() => setConfirmingDelete(false)}
              disabled={busy}
            >
              Manter
            </Button>
          </div>
        </div>
      )}

      {detail.lockAt && (
        <p
          className={`num text-xs font-medium ${detail.isLocked ? "text-negative" : "text-muted"}`}
        >
          {detail.isLocked
            ? `Lista trancada desde as ${detail.lockAt} de ${formatPreviousDayLabel(day)}`
            : `Lista tranca às ${detail.lockAt} de ${formatPreviousDayLabel(day)}`}
        </p>
      )}

      {error && <p className="text-sm text-negative">{error.message}</p>}

      {detail.awaiting.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-md border border-warning-border bg-warning-bg p-3">
          <p className="num text-xs font-semibold text-warning-ink">
            Aguardando nível · {detail.awaiting.length}
          </p>
          <p className="text-xs text-warning-ink">
            Não ocupam vaga. Dê o nível e a pessoa entra na turma (ou na espera)
            — e fica classificada pras próximas aulas.
          </p>
          <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
            {detail.awaiting.map(enrollment => {
              const legacy =
                enrollment.userId === null && enrollment.guestId === null;
              return (
                <li key={enrollment.id} className="flex flex-col gap-1.5 py-2">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <EnrollmentLabel enrollment={enrollment} />
                    <button
                      type="button"
                      onClick={() =>
                        removeEnrollmentMutation.mutate(enrollment.id)
                      }
                      disabled={busy}
                      className="text-action shrink-0 text-negative"
                    >
                      Remover
                    </button>
                  </div>
                  {!legacy && (
                    <div
                      role="group"
                      aria-label={`Nível de ${enrollment.studentName}`}
                      className="grid grid-cols-3 gap-1"
                    >
                      {CLASS_LEVELS.map(level => (
                        <button
                          key={level}
                          type="button"
                          disabled={busy}
                          onClick={() => classify(enrollment, level)}
                          className="min-h-[36px] rounded border border-control bg-card px-2 text-xs font-medium text-ink hover:border-accent disabled:opacity-50"
                        >
                          {level}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {courts.map(court => (
          <AdminCourtCard
            key={court.id}
            detail={detail}
            court={court}
            showLevelWaitlist={
              courts.find(c => c.classLevel === court.classLevel)?.id ===
              court.id
            }
            canRemove={canRemoveCourt}
            disabled={busy}
            onRemove={() => deleteCourtMutation.mutate(court.id)}
            onRemoveEnrollment={id => removeEnrollmentMutation.mutate(id)}
          />
        ))}
      </div>

      {/* Último: acrescentar uma turma ao horário. */}
      {canAddCourt && (
        <div className="flex items-center gap-2 sm:max-w-md">
          <CourtLevelSelect
            id={`new-court-${timeSlotId}`}
            label="Nova turma"
            value={newCourtLevel}
            onChange={setNewCourtLevel}
            disabled={busy}
          />
          <Button
            variant="secondary"
            // O `Button` é `w-full` no celular; aqui ele divide a linha com o
            // seletor de nível, então fica do tamanho do texto.
            className="!w-auto flex-none whitespace-nowrap"
            onClick={() => addCourtMutation.mutate(newCourtLevel)}
            disabled={busy}
          >
            + Turma
          </Button>
        </div>
      )}
    </div>
  );
}
