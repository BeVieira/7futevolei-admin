import { useState } from "react";
import { DraftAddClassForm } from "./DraftAddClassForm";
import { DraftClassCard } from "./DraftClassCard";
import { Button } from "@components";
import {
  ClassDraft,
  ClassDraftEnrollee,
  ClassLevel,
  aulaService,
  usePublishClassDraft,
  useSaveClassDraft,
} from "@domain";
import {
  addOneHour,
  formatDateLabel,
  formatPreviousDayLabel,
  pluralize,
} from "@utils";

type Props = {
  draft: ClassDraft;
  // Depois de postar, a tela pula pra data do rascunho pra mostrar as
  // turmas já publicadas.
  onPublished: (date: string) => void;
};

// O rascunho do dia: turmas e inscrições que só existem neste navegador.
// "Postar turmas", no fim, sobe tudo de uma vez (turmas + inscrições).
export function ClassDraftSection({ draft, onPublished }: Props) {
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  // Onde o formulário de "adicionar turma" está aberto: no horário
  // `startTime` de um bloco, ou "new" pra um horário novo.
  const [addingClassAt, setAddingClassAt] = useState<string | null>(null);
  const saveDraftMutation = useSaveClassDraft();
  const publishMutation = usePublishClassDraft();

  const busy = publishMutation.isPending;
  const courtsCount = aulaService.countDraftCourts(draft);
  const enrolleesCount = draft.timeSlots.reduce(
    (sum, slot) =>
      sum + slot.courts.reduce((s, court) => s + court.enrollees.length, 0),
    0,
  );

  function save(next: ClassDraft | null) {
    publishMutation.reset();
    saveDraftMutation.mutate(next);
  }

  function addEnrollee(courtId: string, enrollee: ClassDraftEnrollee) {
    save(aulaService.addEnrolleeToDraftCourt(draft, courtId, enrollee));
  }

  function removeEnrollee(courtId: string, index: number) {
    save(aulaService.removeEnrolleeFromDraftCourt(draft, courtId, index));
  }

  function removeCourt(courtId: string) {
    save(aulaService.removeCourtFromDraft(draft, courtId));
  }

  function addClass(startTime: string, classLevel: ClassLevel) {
    save(aulaService.addCourtToDraft(draft, startTime, classLevel));
    setAddingClassAt(null);
  }

  function publish() {
    publishMutation.mutate(draft, {
      onSuccess: () => onPublished(draft.date),
    });
  }

  return (
    <section className="flex flex-col gap-6 rounded-lg border border-dashed border-control p-4 sm:p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold tracking-tight text-ink">
          Rascunho · {formatDateLabel(draft.date)}
        </h2>
        <p className="text-sm text-muted">
          Só você vê estas turmas — nada foi publicado ainda. Inscreva quem
          quiser e poste quando estiver pronto.
        </p>
        {draft.lockAt && (
          <p className="num text-xs text-muted">
            Lista tranca às {draft.lockAt} de{" "}
            {formatPreviousDayLabel(draft.date)}.
          </p>
        )}
      </div>

      {draft.timeSlots.length === 0 && (
        <p className="rounded-lg border border-dashed border-control px-4 py-6 text-center text-sm text-muted">
          Nenhuma turma no rascunho. Adicione um horário abaixo.
        </p>
      )}

      {draft.timeSlots.map(slot => (
        <div key={slot.startTime} className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="num text-base font-semibold text-ink">
              {slot.startTime} - {addOneHour(slot.startTime)}
            </h3>
            {aulaService.canAddCourtToDraftTimeSlot(slot) &&
              addingClassAt !== slot.startTime && (
                <button
                  type="button"
                  onClick={() => setAddingClassAt(slot.startTime)}
                  disabled={busy}
                  className="text-action text-ink"
                >
                  + Adicionar turma
                </button>
              )}
          </div>
          {addingClassAt === slot.startTime && (
            <DraftAddClassForm
              formId={`draft-add-${slot.startTime}`}
              startTime={slot.startTime}
              onSubmit={addClass}
              onClose={() => setAddingClassAt(null)}
            />
          )}
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {slot.courts.map(court => (
              <DraftClassCard
                key={court.id}
                court={court}
                disabled={busy}
                onAddEnrollee={enrollee => addEnrollee(court.id, enrollee)}
                onRemoveEnrollee={index => removeEnrollee(court.id, index)}
                onRemoveCourt={() => removeCourt(court.id)}
              />
            ))}
          </div>
        </div>
      ))}

      {addingClassAt === "new" ? (
        <DraftAddClassForm
          formId="draft-add-new"
          onSubmit={addClass}
          onClose={() => setAddingClassAt(null)}
        />
      ) : (
        <Button
          variant="secondary"
          onClick={() => setAddingClassAt("new")}
          disabled={busy}
        >
          + Adicionar horário
        </Button>
      )}

      <div className="flex flex-col gap-3 border-t border-rule pt-4">
        {publishMutation.isError && (
          <p className="text-sm text-negative">
            {publishMutation.error.message}
          </p>
        )}

        {confirmingDiscard ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <p className="text-sm text-ink sm:mr-auto">
              Descartar o rascunho? As turmas e inscrições dele se perdem.
            </p>
            <Button variant="danger" onClick={() => save(null)}>
              Descartar
            </Button>
            <Button
              variant="secondary"
              onClick={() => setConfirmingDiscard(false)}
            >
              Manter
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <p className="num text-sm text-muted sm:mr-auto">
              {pluralize(courtsCount, "turma", "turmas")} ·{" "}
              {pluralize(enrolleesCount, "inscrito", "inscritos")}
            </p>
            <Button
              variant="outline"
              onClick={() => setConfirmingDiscard(true)}
              disabled={busy}
            >
              Descartar rascunho
            </Button>
            <Button onClick={publish} disabled={busy || courtsCount === 0}>
              {busy ? "Postando..." : "Postar turmas"}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
