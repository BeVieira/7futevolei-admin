import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { GuestClaimBanner } from "./components/GuestClaimBanner";
import { StudentTimeSlotCard } from "./components/StudentTimeSlotCard";
import { CalendarModal, DatePickerButton } from "@components";
import {
  enrollmentService,
  useGetGuestEnrollments,
  useGetMe,
  useGetMyEnrollments,
  useGetNextAvailableDate,
  useGetTimeSlotsByDate,
} from "@domain";
import { pluralize } from "@utils";

const DATE_PARAM = "data";
// Horário pra abrir e rolar até ele — é pra onde o login (ou o perfil)
// devolve quem tocou em "Quero participar" sem estar pronto pra se inscrever.
const TIME_SLOT_PARAM = "horario";

export function PublicPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: nextAvailableDate } = useGetNextAvailableDate();
  const [calendarOpen, setCalendarOpen] = useState(false);

  // A data escolhida fica na URL (sobrevive à ida e volta do login).
  // Enquanto a próxima data com aulas ainda não chegou, não escolhemos
  // "hoje" como padrão — senão o usuário vê a tela vazia de "hoje" piscar
  // antes de corrigir pra data certa.
  const date = searchParams.get(DATE_PARAM) ?? nextAvailableDate ?? "";
  const focusedTimeSlotId = Number(searchParams.get(TIME_SLOT_PARAM)) || null;

  const {
    data: timeSlots = [],
    isLoading: isLoadingTimeSlots,
    isError,
    error,
  } = useGetTimeSlotsByDate(date, { enabled: Boolean(date) });

  const isLoading = isLoadingTimeSlots || !date;

  // A lista pública só tem nomes; é por "minhas aulas" (uma query só pra
  // tela toda, não uma por card) que cada card sabe se o usuário logado
  // está inscrito nele.
  const { data: me } = useGetMe();
  const { data: myEnrollments = [] } = useGetMyEnrollments({
    enabled: Boolean(me),
  });
  // Inscrições sem conta feitas deste aparelho (logado ou não — quem se
  // inscreveu sem conta e depois logou continua vendo e cancelando a vaga).
  const { data: guestEnrollments = [] } = useGetGuestEnrollments();

  const courtsCount = timeSlots.reduce(
    (sum, slot) => sum + slot.courts.length,
    0,
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[32px]">
            Aulas
          </h1>
          <p className="num text-sm text-muted">
            {!isLoading && timeSlots.length > 0
              ? `${pluralize(timeSlots.length, "horário", "horários")} · ${pluralize(courtsCount, "turma", "turmas")}`
              : "Escolha a data, o horário e o seu lado da quadra."}
          </p>
        </div>
        <DatePickerButton date={date} onClick={() => setCalendarOpen(true)} />
      </div>

      {me && <GuestClaimBanner />}

      {calendarOpen && date && (
        <CalendarModal
          selectedDate={date}
          onSelect={selected => {
            setSearchParams({ [DATE_PARAM]: selected }, { replace: true });
            setCalendarOpen(false);
          }}
          onClose={() => setCalendarOpen(false)}
        />
      )}

      {isLoading && <p className="text-sm text-muted">Carregando...</p>}
      {isError && <p className="text-sm text-negative">{error?.message}</p>}
      {!isLoading && !isError && timeSlots.length === 0 && (
        <p className="rounded-lg border border-dashed border-control px-4 py-6 text-center text-sm text-muted">
          Ainda não há turmas cadastradas para esta data.
        </p>
      )}

      {timeSlots.length > 0 && (
        // Flex (e não grid): o card aberto com turmas montadas tem a largura
        // das quadras, não de uma coluna fixa (ver `StudentTimeSlotCard`).
        <div className="flex flex-wrap items-start gap-4">
          {timeSlots.map(timeSlot => (
            <StudentTimeSlotCard
              key={timeSlot.id}
              timeSlot={timeSlot}
              me={me ?? null}
              focused={timeSlot.id === focusedTimeSlotId}
              myEnrollment={enrollmentService.findMyEnrollmentInTimeSlot(
                myEnrollments,
                timeSlot.id,
              )}
              guestEnrollment={enrollmentService.findGuestEnrollmentInTimeSlot(
                guestEnrollments,
                timeSlot.id,
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}
