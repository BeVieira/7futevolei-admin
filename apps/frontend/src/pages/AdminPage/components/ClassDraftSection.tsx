import { useState } from "react";
import { DraftAddTimeSlotForm } from "./DraftAddTimeSlotForm";
import { DraftTimeSlotCard } from "./DraftTimeSlotCard";
import { Button } from "@components";
import {
  ClassDraft,
  aulaService,
  useGetLevels,
  usePublishClassDraft,
  useSaveClassDraft,
} from "@domain";
import { formatDateLabel, formatPreviousDayLabel, pluralize } from "@utils";

type Props = {
  draft: ClassDraft;
  // Depois de postar, a tela pula pra data do rascunho pra mostrar os
  // horários já publicados.
  onPublished: (date: string) => void;
};

// O rascunho do dia: horários, turmas e inscrições que só existem neste
// navegador. "Postar turmas", no fim, sobe tudo de uma vez.
export function ClassDraftSection({ draft, onPublished }: Props) {
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [addingTimeSlot, setAddingTimeSlot] = useState(false);
  const { data: levels = [] } = useGetLevels();
  const saveDraftMutation = useSaveClassDraft();
  const publishMutation = usePublishClassDraft();

  const busy = publishMutation.isPending;
  const courtsCount = aulaService.countDraftCourts(draft);
  const enrolleesCount = aulaService.countDraftEnrollees(draft);

  function save(next: ClassDraft | null) {
    publishMutation.reset();
    saveDraftMutation.mutate(next);
  }

  function addTimeSlot(startTime: string) {
    save(aulaService.addTimeSlotToDraft(draft, startTime, levels));
    setAddingTimeSlot(false);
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
          Só você vê estes horários — nada foi publicado ainda. Inscreva quem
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
          Nenhum horário no rascunho. Adicione um abaixo.
        </p>
      )}

      {draft.timeSlots.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {draft.timeSlots.map(slot => (
            <DraftTimeSlotCard
              key={slot.startTime}
              slot={slot}
              disabled={busy}
              onAddEnrollee={enrollee =>
                save(
                  aulaService.addEnrolleeToDraftTimeSlot(
                    draft,
                    slot.startTime,
                    enrollee,
                  ),
                )
              }
              onRemoveEnrollee={index =>
                save(
                  aulaService.removeEnrolleeFromDraftTimeSlot(
                    draft,
                    slot.startTime,
                    index,
                  ),
                )
              }
              onAddCourt={() =>
                save(
                  aulaService.addCourtToDraftTimeSlot(
                    draft,
                    slot.startTime,
                    levels,
                  ),
                )
              }
              onSetCourtLevel={(courtId, level) =>
                save(aulaService.setDraftCourtLevel(draft, courtId, level))
              }
              onRemoveCourt={courtId =>
                save(aulaService.removeCourtFromDraft(draft, courtId))
              }
              onRemoveTimeSlot={() =>
                save(aulaService.removeTimeSlotFromDraft(draft, slot.startTime))
              }
            />
          ))}
        </div>
      )}

      {addingTimeSlot ? (
        <DraftAddTimeSlotForm
          takenStartTimes={draft.timeSlots.map(slot => slot.startTime)}
          onSubmit={addTimeSlot}
          onClose={() => setAddingTimeSlot(false)}
        />
      ) : (
        <Button
          variant="secondary"
          onClick={() => setAddingTimeSlot(true)}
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
              Descartar o rascunho? Os horários e inscrições dele se perdem.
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
              {pluralize(draft.timeSlots.length, "horário", "horários")} ·{" "}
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
            <Button
              onClick={publish}
              disabled={
                busy || courtsCount === 0 || aulaService.draftHasProblems(draft)
              }
            >
              {busy ? "Postando..." : "Postar turmas"}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
