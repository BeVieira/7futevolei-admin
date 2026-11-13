import { useState } from "react";
import { AdminEnrollChoice, AdminEnrollForm } from "./AdminEnrollForm";
import { Avatar, Button, ClassSessionCard, GuestBadge } from "@components";
import { PeopleIcon } from "@assets";
import {
  ClassDraftCourt,
  ClassDraftEnrollee,
  ClassDraftEnrolleePreview,
  aulaService,
  enrollmentService,
} from "@domain";

type Props = {
  court: ClassDraftCourt;
  disabled: boolean;
  onAddEnrollee: (enrollee: ClassDraftEnrollee) => void;
  onRemoveEnrollee: (index: number) => void;
  onRemoveCourt: () => void;
};

// Turma do rascunho: mesma cara da turma postada, mas tudo é local — ninguém
// além do admin vê até "Postar turmas". Confirmado × espera é a previsão
// pela ordem de inscrição (a mesma regra que o backend aplica ao postar).
export function DraftClassCard({
  court,
  disabled,
  onAddEnrollee,
  onRemoveEnrollee,
  onRemoveCourt,
}: Props) {
  const [addingStudent, setAddingStudent] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  const { capacity, confirmed, waitlist } = aulaService.previewDraftCourt(court);
  const sideCapacity = aulaService.getSideCapacity(capacity);
  const leftCount = confirmed.filter(e => e.enrollee.side === "LEFT").length;
  const rightCount = confirmed.filter(e => e.enrollee.side === "RIGHT").length;

  function closeEnrollForm() {
    setEnrollError(null);
    setAddingStudent(false);
  }

  function handleEnroll({ enrollee, user }: AdminEnrollChoice) {
    if (user && user.preferredSide) {
      if (aulaService.isUserInDraftCourt(court, user.id)) {
        setEnrollError("Aluno já está nesta turma");
        return;
      }
      onAddEnrollee({
        userId: user.id,
        name: user.name,
        photoUrl: user.photoUrl,
        side: user.preferredSide,
      });
    } else if ("guestName" in enrollee) {
      onAddEnrollee(enrollee);
    }
    closeEnrollForm();
  }

  return (
    <ClassSessionCard
      title={court.classLevel}
      occupancy={{ filled: confirmed.length, total: capacity }}
      defaultCollapsed={false}
      headerRight={
        <span className="num flex items-center gap-1.5 text-sm text-muted">
          <PeopleIcon className="h-4 w-4" />
          <span>
            <span className="font-semibold text-ink">
              {court.enrollees.length}
            </span>
            /{capacity}
          </span>
        </span>
      }
    >
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onRemoveCourt}
          disabled={disabled}
          className="text-action text-negative"
        >
          Remover turma
        </button>
      </div>

      <DraftEnrolleeList
        label="Confirmados"
        emptyLabel="Ninguém inscrito ainda."
        items={confirmed}
        disabled={disabled}
        onRemove={onRemoveEnrollee}
      />
      {waitlist.length > 0 && (
        <DraftEnrolleeList
          label="Lista de espera"
          items={waitlist}
          disabled={disabled}
          onRemove={onRemoveEnrollee}
        />
      )}

      {addingStudent ? (
        <AdminEnrollForm
          formId={`draft-${court.id}`}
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
  label: string;
  emptyLabel?: string;
  items: ClassDraftEnrolleePreview[];
  disabled: boolean;
  onRemove: (index: number) => void;
}) {
  if (items.length === 0) {
    return emptyLabel ? <p className="text-sm text-muted">{emptyLabel}</p> : null;
  }

  return (
    <div>
      <p className="num mb-1 text-xs font-medium text-muted">
        {label} · {items.length}
      </p>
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
              {"guestName" in enrollee && <GuestBadge />}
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
