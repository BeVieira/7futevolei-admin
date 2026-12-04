import { useState } from "react";
import {
  Button,
  ClassSessionCard,
  CourtLevelSelect,
  GuestBadge,
  LevelBadge,
} from "@components";
import { PeopleIcon } from "@assets";
import {
  AdminEnrollmentSummary,
  AdminTimeSlotDetail,
  ClassLevel,
  Court,
  enrollmentService,
  useUpdateCourt,
  useUpdateTimeSlot,
} from "@domain";
import { buildLockTimeOptions, formatPreviousDayLabel } from "@utils";

// Vagas de uma turma: par (metade de cada lado).
const COURT_CAPACITY_OPTIONS = [2, 4, 6, 8, 10, 12];

type Props = {
  detail: AdminTimeSlotDetail;
  court: Court;
  // A espera é do nível, não da turma: aparece só no primeiro card de cada
  // nível do horário.
  showLevelWaitlist: boolean;
  canRemove: boolean;
  disabled: boolean;
  onRemove: () => void;
  onRemoveEnrollment: (enrollmentId: number) => void;
};

// Uma turma de um horário postado (visão do admin): "Editar · Remover" no
// topo, a lotação, quem está nela e — no primeiro card do nível — a lista
// de espera daquele nível. O "Editar" muda o nível (só com a turma vazia),
// as vagas e a trava da lista (que é do horário: vale pra todas as turmas
// dele).
export function AdminCourtCard({
  detail,
  court,
  showLevelWaitlist,
  canRemove,
  disabled,
  onRemove,
  onRemoveEnrollment,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [classLevel, setClassLevel] = useState<ClassLevel>(court.classLevel);
  const [capacity, setCapacity] = useState(court.capacity);
  const [lockAt, setLockAt] = useState("");
  const updateCourtMutation = useUpdateCourt(detail.id);
  const updateTimeSlotMutation = useUpdateTimeSlot(detail.id);

  const players = detail.confirmed.filter(e => e.courtId === court.id);
  const waitlist = showLevelWaitlist
    ? detail.waitlist.filter(e => e.classLevel === court.classLevel)
    : [];
  const day = detail.date.slice(0, 10);
  const saving =
    updateCourtMutation.isPending || updateTimeSlotMutation.isPending;
  const busy = disabled || saving;
  const saveError = updateCourtMutation.error ?? updateTimeSlotMutation.error;

  function startEditing() {
    updateCourtMutation.reset();
    updateTimeSlotMutation.reset();
    setClassLevel(court.classLevel);
    setCapacity(court.capacity);
    setLockAt(detail.lockAt ?? "");
    setEditing(true);
  }

  // Só manda o que mudou: nível/vagas pra turma, trava pro horário.
  async function save() {
    try {
      const courtChanges = {
        ...(classLevel !== court.classLevel ? { classLevel } : {}),
        ...(capacity !== court.capacity ? { capacity } : {}),
      };
      if (Object.keys(courtChanges).length > 0) {
        await updateCourtMutation.mutateAsync({
          courtId: court.id,
          changes: courtChanges,
        });
      }
      if ((lockAt || null) !== detail.lockAt) {
        await updateTimeSlotMutation.mutateAsync({ lockAt: lockAt || null });
      }
      setEditing(false);
    } catch {
      // O erro aparece no card (`saveError`).
    }
  }

  return (
    <ClassSessionCard
      title={court.classLevel}
      occupancy={{ filled: players.length, total: court.capacity }}
      headerRight={
        <span className="num flex items-center gap-1.5 text-sm text-muted">
          <PeopleIcon className="h-4 w-4" />
          <span>
            <span className="font-semibold text-ink">{players.length}</span>/
            {court.capacity}
          </span>
        </span>
      }
    >
      {editing ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <CourtLevelSelect
              id={`court-${court.id}-level`}
              label="Nível"
              value={classLevel}
              onChange={setClassLevel}
              // Turma exclusiva de um nível: com gente dentro, não muda.
              disabled={busy || players.length > 0}
            />
            {players.length > 0 && (
              <p className="text-xs text-muted">
                O nível só muda com a turma vazia.
              </p>
            )}
          </div>
          <label
            htmlFor={`court-${court.id}-capacity`}
            className="flex items-center gap-2"
          >
            <span className="text-sm font-medium text-ink">Vagas</span>
            <select
              id={`court-${court.id}-capacity`}
              value={capacity}
              disabled={busy}
              onChange={e => setCapacity(Number(e.target.value))}
              className="field num flex-1 text-base"
            >
              {!COURT_CAPACITY_OPTIONS.includes(capacity) && (
                <option value={capacity}>{capacity}</option>
              )}
              {COURT_CAPACITY_OPTIONS.map(option => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <div>
            <label
              className="mb-2 block text-sm font-medium text-ink"
              htmlFor={`court-${court.id}-lock`}
            >
              Trancar lista às (opcional)
            </label>
            <select
              id={`court-${court.id}-lock`}
              value={lockAt}
              disabled={busy}
              onChange={e => setLockAt(e.target.value)}
              className="field"
            >
              <option value="">Não trancar</option>
              {lockAt && !buildLockTimeOptions().includes(lockAt) && (
                <option value={lockAt}>{lockAt}</option>
              )}
              {buildLockTimeOptions().map(time => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-muted">
              Tranca no dia anterior ({formatPreviousDayLabel(day)}). Vale para
              todas as turmas deste horário.
            </p>
          </div>
          {saveError && (
            <p className="text-sm text-negative">{saveError.message}</p>
          )}
          <div className="flex gap-2">
            <Button onClick={save} disabled={busy}>
              Salvar
            </Button>
            <Button
              variant="secondary"
              onClick={() => setEditing(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-4">
          <button
            type="button"
            onClick={startEditing}
            disabled={disabled}
            className="text-action text-ink"
          >
            Editar
          </button>
          {canRemove && (
            <button
              type="button"
              onClick={onRemove}
              disabled={disabled}
              className="text-action text-negative"
            >
              Remover
            </button>
          )}
        </div>
      )}

      <EnrollmentList
        label="Confirmados"
        emptyLabel="Ninguém nesta turma ainda."
        enrollments={players}
        disabled={disabled}
        onRemove={onRemoveEnrollment}
      />
      {waitlist.length > 0 && (
        <EnrollmentList
          label={`Lista de espera · ${court.classLevel}`}
          enrollments={waitlist}
          disabled={disabled}
          onRemove={onRemoveEnrollment}
        />
      )}
    </ClassSessionCard>
  );
}

function EnrollmentList({
  label,
  emptyLabel,
  enrollments,
  disabled,
  onRemove,
}: {
  label: string;
  emptyLabel?: string;
  enrollments: AdminEnrollmentSummary[];
  disabled: boolean;
  onRemove: (enrollmentId: number) => void;
}) {
  if (enrollments.length === 0) {
    return emptyLabel ? (
      <p className="text-sm text-muted">{emptyLabel}</p>
    ) : null;
  }
  return (
    <div>
      <p className="num mb-1 text-xs font-medium text-muted">
        {label} · {enrollments.length}
      </p>
      <ul className="flex flex-col divide-y divide-rule">
        {enrollments.map(enrollment => (
          <li
            key={enrollment.id}
            className="flex min-h-[40px] items-center justify-between gap-2 py-1.5 text-sm"
          >
            <EnrollmentLabel enrollment={enrollment} />
            <button
              type="button"
              onClick={() => onRemove(enrollment.id)}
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

// Nome, nível atual e lado, com a etiqueta "convidado" pra quem não tem
// conta. Convidado legado (só o nome, sem cadastro) não tem nível.
export function EnrollmentLabel({
  enrollment,
}: {
  enrollment: AdminEnrollmentSummary;
}) {
  const isLegacyGuest =
    enrollment.userId === null && enrollment.guestId === null;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className="font-medium text-ink">{enrollment.studentName}</span>
      {enrollmentService.isGuest(enrollment) && <GuestBadge />}
      {!isLegacyGuest && <LevelBadge level={enrollment.level} />}
      <span className="text-xs text-muted">
        {enrollmentService.sideLabel(enrollment.side)}
      </span>
    </span>
  );
}
