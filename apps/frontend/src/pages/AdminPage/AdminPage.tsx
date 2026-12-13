import { FormEvent, useState } from "react";
import {
  AdminTabs,
  Button,
  CalendarModal,
  Card,
  CollapsibleSectionHeader,
  DatePickerButton,
} from "@components";
import {
  Level,
  TimeSlotInput,
  aulaService,
  useGetClassDraft,
  useGetLevels,
  useGetNextAvailableDate,
  useGetTimeSlotsByDate,
  useSaveClassDraft,
} from "@domain";
import {
  addOneHour,
  buildLockTimeOptions,
  formatDateLabel,
  formatPreviousDayLabel,
} from "@utils";

import { AdminTimeSlotSection } from "./components/AdminTimeSlotSection";
import { ClassDraftSection } from "./components/ClassDraftSection";
import { HorarioBlockEditor } from "./components/HorarioBlockEditor";
import { NotifyClassesOpenedButton } from "./components/NotifyClassesOpenedButton";

export function AdminPage() {
  const { data: nextAvailableDate } = useGetNextAvailableDate();
  const [manualDate, setManualDate] = useState<string | null>(null);
  const { data: levels = [] } = useGetLevels();
  // Os blocos do formulário só passam a existir quando o admin mexe neles:
  // até lá, valem os padrões (um horário com uma turma de cada nível), que
  // dependem da lista de níveis da API.
  const [editedBlocks, setEditedBlocks] = useState<TimeSlotInput[] | null>(
    null,
  );
  const blocks = editedBlocks ?? [aulaService.buildDefaultTimeSlot(levels)];
  function setBlocks(update: (current: TimeSlotInput[]) => TimeSlotInput[]) {
    setEditedBlocks(current =>
      update(current ?? [aulaService.buildDefaultTimeSlot(levels)]),
    );
  }
  const [formCollapsed, setFormCollapsed] = useState(true);
  const [lockAt, setLockAt] = useState("20:00");
  const [calendarOpen, setCalendarOpen] = useState(false);

  const date = manualDate ?? nextAvailableDate ?? "";

  const { data: timeSlots = [], isLoading: isLoadingTimeSlots } =
    useGetTimeSlotsByDate(date, { enabled: Boolean(date) });
  const isLoading = isLoadingTimeSlots || !date;

  const { data: draft = null } = useGetClassDraft();
  const saveDraftMutation = useSaveClassDraft();

  function updateBlockStartTime(index: number, value: string) {
    setBlocks(prev =>
      prev.map((block, i) =>
        i === index ? { ...block, startTime: value } : block,
      ),
    );
  }

  function updateBlockCourts(index: number, count: number) {
    const safeCount = aulaService.clampCourtsCount(count);
    setBlocks(prev =>
      prev.map((block, i) => {
        if (i !== index) return block;
        const blockLevels = [...block.levels];
        while (blockLevels.length < safeCount) {
          const next = aulaService.nextCourtLevel(levels, blockLevels.length);
          if (!next) break;
          blockLevels.push(next);
        }
        blockLevels.length = Math.min(blockLevels.length, safeCount);
        return { ...block, levels: blockLevels };
      }),
    );
  }

  function updateBlockLevel(
    blockIndex: number,
    courtIndex: number,
    level: Level,
  ) {
    setBlocks(prev =>
      prev.map((block, i) => {
        if (i !== blockIndex) return block;
        const blockLevels = [...block.levels];
        blockLevels[courtIndex] = level;
        return { ...block, levels: blockLevels };
      }),
    );
  }

  // O horário novo começa uma hora depois do anterior (aulas de 1h em
  // sequência: 06:00, 07:00, 08:00...).
  function addBlock() {
    setBlocks(prev => {
      const last = prev[prev.length - 1];
      return [
        ...prev,
        aulaService.buildDefaultTimeSlot(
          levels,
          last ? addOneHour(last.startTime) : undefined,
        ),
      ];
    });
  }

  // Divisores de horário abertos (por id) — começam fechados.
  const [expandedSlots, setExpandedSlots] = useState<Set<number>>(
    () => new Set(),
  );

  function toggleSlot(timeSlotId: number) {
    setExpandedSlots(prev => {
      const next = new Set(prev);
      if (next.has(timeSlotId)) {
        next.delete(timeSlotId);
      } else {
        next.add(timeSlotId);
      }
      return next;
    });
  }

  function removeBlock(index: number) {
    setBlocks(prev => prev.filter((_, i) => i !== index));
  }

  // Gera o rascunho só neste navegador — nada vai pro banco até "Postar
  // turmas", no fim da página. Um rascunho por vez.
  function handleGenerateDraft(e: FormEvent) {
    e.preventDefault();
    if (draft) return;
    saveDraftMutation.mutate(
      aulaService.buildClassDraft(date, blocks, lockAt || null),
      { onSuccess: () => setFormCollapsed(true) },
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[32px]">
          Admin
        </h1>
        <AdminTabs />
      </div>

      <DatePickerButton date={date} onClick={() => setCalendarOpen(true)} />

      {calendarOpen && date && (
        <CalendarModal
          selectedDate={date}
          onSelect={selected => {
            setManualDate(selected);
            setCalendarOpen(false);
          }}
          onClose={() => setCalendarOpen(false)}
        />
      )}

      <Card>
        <CollapsibleSectionHeader
          label="Criar turmas"
          collapsed={formCollapsed}
          onToggle={() => setFormCollapsed(v => !v)}
        />
        {!formCollapsed && draft && (
          <p className="mt-4 text-sm text-muted">
            Você já tem um rascunho para{" "}
            <span className="font-medium text-ink">
              {formatDateLabel(draft.date)}
            </span>{" "}
            no fim da página. Poste ou descarte antes de gerar outro.
          </p>
        )}
        {!formCollapsed && !draft && (
          <form
            onSubmit={handleGenerateDraft}
            className="mt-4 flex flex-col gap-4"
          >
            <p className="text-sm text-muted">
              Criando para{" "}
              <span className="font-medium text-ink">
                {formatDateLabel(date)}
              </span>
            </p>

            <div>
              <label
                className="mb-2 block text-sm font-medium text-ink"
                htmlFor="admin-lock-at"
              >
                Trancar lista às (opcional)
              </label>
              <select
                id="admin-lock-at"
                value={lockAt}
                onChange={e => setLockAt(e.target.value)}
                className="field text-base"
              >
                <option value="">Não trancar</option>
                {buildLockTimeOptions().map(time => (
                  <option key={time} value={time}>
                    {time}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-muted">
                A lista tranca no dia anterior ({formatPreviousDayLabel(date)}
                ), no horário escolhido. Após isso, quem já estiver inscrito não
                poderá mais cancelar. Vale para todos os horários deste
                rascunho.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              {blocks.map((block, index) => (
                <HorarioBlockEditor
                  key={index}
                  index={index}
                  startTime={block.startTime}
                  levels={block.levels}
                  onStartTimeChange={value =>
                    updateBlockStartTime(index, value)
                  }
                  onCourtsChange={count => updateBlockCourts(index, count)}
                  onLevelChange={(courtIndex, level) =>
                    updateBlockLevel(index, courtIndex, level)
                  }
                  onRemove={() => removeBlock(index)}
                  canRemove={blocks.length > 1}
                />
              ))}
              <Button type="button" variant="secondary" onClick={addBlock}>
                + Adicionar horário
              </Button>
            </div>

            <Button
              type="submit"
              disabled={
                saveDraftMutation.isPending ||
                blocks.some(block => block.levels.length === 0)
              }
            >
              Gerar rascunho
            </Button>
          </form>
        )}
      </Card>

      <div className="flex flex-col gap-6 pt-2">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight text-ink">
            Turmas do dia
          </h2>
          <NotifyClassesOpenedButton
            date={date}
            disabled={isLoading || timeSlots.length === 0}
          />
        </div>
        {isLoading && <p className="text-sm text-muted">Carregando...</p>}
        {!isLoading && timeSlots.length === 0 && (
          <p className="rounded-lg border border-dashed border-control px-4 py-6 text-center text-sm text-muted">
            Ainda não há turmas cadastradas para esta data.
          </p>
        )}
        {timeSlots.map(timeSlot => (
          <AdminTimeSlotSection
            key={timeSlot.id}
            timeSlot={timeSlot}
            collapsed={!expandedSlots.has(timeSlot.id)}
            onToggle={() => toggleSlot(timeSlot.id)}
          />
        ))}
      </div>

      {draft && (
        <ClassDraftSection
          draft={draft}
          onPublished={publishedDate => setManualDate(publishedDate)}
        />
      )}
    </div>
  );
}
