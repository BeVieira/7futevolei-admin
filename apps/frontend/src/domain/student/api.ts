import { API_BASE_URL, apiFetch, handleResponse } from "@utils";
import { ClassLevel } from "@domain/aula/types";
import { GuestMergeResult } from "@domain/enrollment/types";
import { Student } from "./types";

const BASE_URL = `${API_BASE_URL}/students`;

function listStudents(search = ""): Promise<Student[]> {
  const query = search ? `?search=${encodeURIComponent(search)}` : "";
  return apiFetch(`${BASE_URL}${query}`).then(res => handleResponse(res));
}

function setStudentLevel(
  student: Pick<Student, "kind" | "id">,
  level: ClassLevel | null,
): Promise<{ id: number; level: ClassLevel | null }> {
  const kindPath = student.kind === "user" ? "users" : "guests";
  return apiFetch(`${BASE_URL}/${kindPath}/${student.id}/level`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ level }),
  }).then(res => handleResponse(res));
}

// Junta o convidado `guestId` em `into` (conta ou outro convidado).
function mergeGuest(
  guestId: number,
  into: Pick<Student, "kind" | "id">,
): Promise<GuestMergeResult> {
  return apiFetch(`${BASE_URL}/merge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      guestId,
      into: into.kind === "user" ? { userId: into.id } : { guestId: into.id },
    }),
  }).then(res => handleResponse(res));
}

export const studentApi = { listStudents, setStudentLevel, mergeGuest };
