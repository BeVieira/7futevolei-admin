import { useState } from "react";
import { Button } from "@components";
import {
  enrollmentService,
  useClaimDeviceGuests,
  useGetDeviceGuests,
} from "@domain";
import { pluralize } from "@utils";

// Quem logou num aparelho onde já se inscreveu como convidado: oferece
// juntar esse convidado ao perfil (as vagas viram da conta, e o nível e o
// lado vêm junto). Pergunta antes porque o aparelho pode ser emprestado —
// "Não sou eu" não pergunta de novo neste aparelho.
export function GuestClaimBanner() {
  const [dismissed, setDismissed] = useState(() =>
    enrollmentService.isGuestClaimDismissed(),
  );
  const { data: guests = [] } = useGetDeviceGuests({ enabled: !dismissed });
  const claimMutation = useClaimDeviceGuests();

  if (claimMutation.isSuccess) {
    const { moved, conflicts } = claimMutation.data;
    return (
      <p className="rounded-md bg-accent-soft px-4 py-3 text-sm text-accent-ink">
        Pronto!{" "}
        {moved > 0
          ? `${pluralize(moved, "inscrição passou", "inscrições passaram")} pro seu perfil.`
          : "Seu perfil foi atualizado."}
        {conflicts > 0 &&
          ` ${pluralize(conflicts, "vaga de convidado ficou", "vagas de convidado ficaram")} separada${conflicts > 1 ? "s" : ""} porque você já estava inscrito no mesmo horário — cancele a que sobrar.`}
      </p>
    );
  }

  if (dismissed || guests.length === 0) return null;

  const names = [...new Set(guests.map(g => g.name))].join(", ");
  const enrollments = guests.reduce((sum, g) => sum + g.enrollmentsCount, 0);

  function dismiss() {
    enrollmentService.dismissGuestClaim();
    setDismissed(true);
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-accent-light bg-accent-soft p-4">
      <div className="flex flex-col gap-1 text-sm text-ink">
        <p className="font-semibold text-accent-ink">
          Você já jogou como convidado neste aparelho?
        </p>
        <p>
          Encontramos “{names}”
          {enrollments > 0 &&
            ` com ${pluralize(enrollments, "inscrição", "inscrições")}`}
          . Junte ao seu perfil: as vagas e o nível que o professor deu vêm
          junto.
        </p>
      </div>
      {claimMutation.isError && (
        <p className="text-sm text-negative">{claimMutation.error.message}</p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          onClick={() => claimMutation.mutate()}
          disabled={claimMutation.isPending}
        >
          Juntar ao meu perfil
        </Button>
        <Button
          variant="secondary"
          onClick={dismiss}
          disabled={claimMutation.isPending}
        >
          Não sou eu
        </Button>
      </div>
    </div>
  );
}
