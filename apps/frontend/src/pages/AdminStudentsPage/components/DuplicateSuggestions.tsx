import { useState } from "react";
import { Button, Card, GuestBadge, LevelBadge } from "@components";
import {
  Student,
  StudentDuplicate,
  studentService,
  useMergeGuest,
} from "@domain";
import { formatShortDate } from "@utils";

type Props = {
  students: Student[];
};

// "Possíveis duplicados": convidados com o mesmo nome de outra pessoa
// (ex.: o convidado que depois criou a conta, ou que se inscreveu de outro
// aparelho). Juntar passa as inscrições e o nível pro destino; "Não é a
// mesma" esconde o par neste aparelho.
export function DuplicateSuggestions({ students }: Props) {
  // Os descartes ficam no `localStorage`; o contador só faz a lista
  // re-renderizar (e reler os descartes) depois de "Não é a mesma pessoa".
  const [, setDismissedCount] = useState(0);
  const duplicates = studentService.findPossibleDuplicates(students);
  const mergeMutation = useMergeGuest();

  if (duplicates.length === 0) return null;

  function dismiss(duplicate: StudentDuplicate) {
    studentService.dismissDuplicate(duplicate.key);
    setDismissedCount(n => n + 1);
  }

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-base font-semibold text-ink">
          Possíveis duplicados · {duplicates.length}
        </h2>
        <p className="text-xs text-muted">
          Mesmo nome em dois cadastros. Juntar passa as inscrições e o nível do
          convidado pra quem fica.
        </p>
      </div>
      {mergeMutation.isError && (
        <p className="text-sm text-negative">{mergeMutation.error.message}</p>
      )}
      <ul className="flex flex-col divide-y divide-rule">
        {duplicates.map(duplicate => (
          <li
            key={duplicate.key}
            className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
          >
            <div className="flex flex-col gap-1 text-sm">
              <PersonLine student={duplicate.guest} />
              <span className="text-xs text-muted">vai para</span>
              <PersonLine student={duplicate.into} />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                onClick={() =>
                  mergeMutation.mutate({
                    guestId: duplicate.guest.id,
                    into: duplicate.into,
                  })
                }
                disabled={mergeMutation.isPending}
              >
                Juntar
              </Button>
              <Button
                variant="secondary"
                onClick={() => dismiss(duplicate)}
                disabled={mergeMutation.isPending}
              >
                Não é a mesma pessoa
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PersonLine({ student }: { student: Student }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className="font-medium text-ink">{student.name}</span>
      {student.kind === "guest" ? (
        <GuestBadge />
      ) : (
        <span className="text-[11px] text-muted">conta</span>
      )}
      <LevelBadge level={student.level} />
      {student.lastEnrolledAt && (
        <span className="num text-xs text-muted">
          última aula {formatShortDate(student.lastEnrolledAt)}
        </span>
      )}
    </span>
  );
}
