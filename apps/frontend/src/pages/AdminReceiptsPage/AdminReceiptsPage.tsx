import { useState } from "react";
import { AdminTabs, CalendarModal, DatePickerButton } from "@components";
import { useGetNextAvailableDate, useGetTimeSlotsByDate } from "@domain";

import { ReceiptReviewCard } from "./components/ReceiptReviewCard";

export function AdminReceiptsPage() {
  const { data: nextAvailableDate } = useGetNextAvailableDate();
  const [manualDate, setManualDate] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const date = manualDate ?? nextAvailableDate ?? "";

  const { data: timeSlots = [], isLoading: isLoadingTimeSlots } =
    useGetTimeSlotsByDate(date, { enabled: Boolean(date) });
  const isLoading = isLoadingTimeSlots || !date;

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

      <div className="flex flex-col gap-6">
        {isLoading && <p className="text-sm text-muted">Carregando...</p>}
        {!isLoading && timeSlots.length === 0 && (
          <p className="rounded-lg border border-dashed border-control px-4 py-6 text-center text-sm text-muted">
            Ainda não há turmas cadastradas para esta data.
          </p>
        )}
        {timeSlots.length > 0 && (
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {timeSlots.map(timeSlot => (
              <ReceiptReviewCard key={timeSlot.id} timeSlotId={timeSlot.id} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
