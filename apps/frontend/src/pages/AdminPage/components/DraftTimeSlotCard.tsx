import { useState } from "react";
import { AdminEnrollChoice, AdminEnrollForm } from "./AdminEnrollForm";
import {
  Avatar,
  Button,
  ClassSessionCard,
  CourtLevelSelect,
  GuestBadge,
  LevelBadge,
} from "@components";
import { PeopleIcon } from "@assets";
import {
  ClassDraftEnrollee,
  ClassDraftEnrolleePreview,
  ClassDraftTimeSlot,
  ClassLevel,
  aulaService,
  enrollmentService,
} from "@domain";
import { addOneHour } from "@utils";

type Props = {
  slot: ClassDraftTimeSlot;
  disabled: boolean;
  onAddEnrollee: (enrollee: ClassDraftEnrollee) => void;
  onRemoveEnrollee: (index: number) => void;
  onAddCourt: () => void;
  onSetCourtLevel: (courtId: string, level: ClassLevel) => void;
  onRemoveCourt: (courtId: string) => void;
  onRemoveTimeSlot: () => void;
};

// Horário do rascunho: mesma cara do horário postado, mas tudo é local —
// ninguém além do admin vê até "Postar turmas". Turma × espera × aguardando
// nível é a previsão pela ordem de inscrição (a mesma regra que o backend
// aplica ao postar). Quem tem nível sem turma do nível no horário aparece
// como problema — o rascunho não posta assim.
export function DraftTimeSlotCard({
  slot,
  disabled,
  onAddEnrollee,
  onRemoveEnrollee,
  onAddCourt,
  onSetCourtLevel,
  onRemoveCourt,
  onRemoveTimeSlot,
}: Props) {
  const [addingStudent, setAddingStudent] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  const { capacity, confirmed, waitlist, awaiting, problems } =
    aulaService.previewDraftTimeSlot(slot);
  const sideCapacity = capacity / 2;
  const leftCount = confirmed.filter(e => e.enrollee.side === "LEFT").length;
  const rightCount = confirmed.filter(e => e.enrollee.side === "RIGHT").length;
  const canRemoveCourt = aulaService.canRemoveCourtFromDraftTimeSlot(slot);

  function closeEnrollForm() {
    setEnrollError(null);
    setAddingStudent(false);
  }

  function handleEnroll({ enrollee, student }: AdminEnrollChoice) {
    let draftEnrollee: ClassDraftEnrollee;
    if (student?.kind === "user" && student.side) {
      draftEnrollee = {
        userId: student.id,
        name: student.name,
        photoUrl: student.photoUrl,
        side: student.side,
        level: student.level,
      };
    } else if (student?.kind === "guest" && "guestId" in enrollee) {
      draftEnrollee = {
        guestId: student.id,
        name: student.name,
        side: enrollee.side ?? student.side ?? "LEFT",
        level: student.level,
      };
    } else if ("guestName" in enrollee) {
      draftEnrollee = enrollee;
    } else {
      return;
    }
    if (aulaService.isEnrolleeInDraftTimeSlot(slot, draftEnrollee)) {
      setEnrollError("Já está neste horário");
      return;
    }
    onAddEnrollee(draftEnrollee);
    closeEnrollForm();
  }

  return (
    <ClassSessionCard
      title={`${slot.startTime} - ${addOneHour(slot.startTime)}`}
      occupancy={{ filled: confirmed.length, total: capacity }}
      defaultCollapsed={false}
      headerRight={
        <span className="num flex items-center gap-1.5 text-sm text-muted">
          <PeopleIcon className="h-4 w-4" />
          <span>
            <span className="font-semibold text-ink">
              {slot.enrollees.length}
            </span>
            /{capacity}
          </span>
        </span>
      }
    >
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onRemoveTimeSlot}
          disabled={disabled}
          className="text-action text-negative"
        >
          Remover horário
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <ul className="flex flex-col gap-3">
          {slot.courts.map((court, index) => (
            <li key={court.id} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <CourtLevelSelect
                  id={`draft-court-${court.id}`}
                  label={`Turma ${index + 1}`}
                  value={court.classLevel}
                  disabled={disabled}
                  onChange={level => onSetCourtLevel(court.id, level)}
                />
                {canRemoveCourt && (
                  <button
                    type="button"
                    onClick={() => onRemoveCourt(court.id)}
                    disabled={disabled}
                    aria-label={`Remover turma ${index + 1}`}
                    className="text-action flex-none text-negative"
                  >
                    Remover
                  </button>
                )}
              </div>
              <DraftEnrolleeList
                items={confirmed.filter(e => e.courtId === court.id)}
                disabled={disabled}
                onRemove={onRemoveEnrollee}
              />
            </li>
          ))}
        </ul>
        {aulaService.canAddCourtToDraftTimeSlot(slot) && (
          <button
            type="button"
            onClick={onAddCourt}
            disabled={disabled}
            className="text-action self-start text-ink"
          >
            + Turma
          </button>
        )}
      </div>

      {waitlist.length > 0 && (
        <DraftEnrolleeList
          label="Lista de espera"
          items={waitlist}
          disabled={disabled}
          onRemove={onRemoveEnrollee}
        />
      )}
      {awaiting.length > 0 && (
        <DraftEnrolleeList
          label="Aguardando nível"
          items={awaiting}
          disabled={disabled}
          onRemove={onRemoveEnrollee}
        />
      )}
      {slot.enrollees.length === 0 && (
        <p className="text-sm text-muted">Ninguém inscrito ainda.</p>
      )}
      {problems.length > 0 && (
        <ul className="list-disc rounded-md bg-negative-bg py-2 pl-7 pr-3 text-sm text-negative-ink">
          {problems.map(problem => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}

      {addingStudent ? (
        <AdminEnrollForm
          formId={`draft-${slot.startTime}`}
          sideCapacity={sideCapacity}
          leftCount={leftCount}
          rightCount={rightCount}
          onSubmit={handleEnroll}
          onClose={closeEnrollForm}
          error={enrollError}
        />
      ) : (
        <Button
          variant="secondary"
          onClick={() => setAddingStudent(true)}
          disabled={disabled}
        >
          Inscrever aluno
        </Button>
      )}
    </ClassSessionCard>
  );
}

function DraftEnrolleeList({
  label,
  emptyLabel,
  items,
  disabled,
  onRemove,
}: {
  label?: string;
  emptyLabel?: string;
  items: ClassDraftEnrolleePreview[];
  disabled: boolean;
  onRemove: (index: number) => void;
}) {
  if (items.length === 0) {
    return emptyLabel ? (
      <p className="text-sm text-muted">{emptyLabel}</p>
    ) : null;
  }

  return (
    <div>
      {label && (
        <p className="num mb-1 text-xs font-medium text-muted">
          {label} · {items.length}
        </p>
      )}
      <ul className="flex flex-col divide-y divide-rule">
        {items.map(({ enrollee, index }) => (
          <li
            key={index}
            className="flex min-h-[40px] items-center justify-between gap-2 py-1.5 text-sm"
          >
            <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {"userId" in enrollee && (
                <Avatar
                  name={enrollee.name}
                  photoUrl={enrollee.photoUrl}
                  className="h-5 w-5 text-[10px]"
                />
              )}
              <span className="font-medium text-ink">
                {aulaService.draftEnrolleeName(enrollee)}
              </span>
              {aulaService.isDraftEnrolleeGuest(enrollee) && <GuestBadge />}
              <LevelBadge level={aulaService.draftEnrolleeLevel(enrollee)} />
              <span className="text-xs text-muted">
                {enrollmentService.sideLabel(enrollee.side)}
              </span>
            </span>
            <button
              type="button"
              onClick={() => onRemove(index)}
              disabled={disabled}
              className="text-action shrink-0 text-negative"
            >
              Remover
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
