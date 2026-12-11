import { API_BASE_URL, apiFetch, handleResponse } from "@utils";
import { ClassLevel } from "@domain/aula/types";
import { Side } from "@domain/enrollment/types";
import { Student } from "./types";

const BASE_URL = `${API_BASE_URL}/students`;

function listStudents(search = ""): Promise<Student[]> {
  const query = search ? `?search=${encodeURIComponent(search)}` : "";
  return apiFetch(`${BASE_URL}${query}`).then(res => handleResponse(res));
}

function setStudentLevel(
  student: Pick<Student, "id">,
  level: ClassLevel | null,
): Promise<{ id: number; level: ClassLevel | null }> {
  return apiFetch(`${BASE_URL}/users/${student.id}/level`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ level }),
  }).then(res => handleResponse(res));
}

function createGuest(guest: {
  name: string;
  side: Side;
  level: ClassLevel | null;
}): Promise<Student> {
  return apiFetch(`${BASE_URL}/guest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(guest),
  }).then(res => handleResponse(res));
}

export const studentApi = { listStudents, setStudentLevel, createGuest };
