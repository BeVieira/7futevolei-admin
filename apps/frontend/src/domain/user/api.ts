import { API_BASE_URL, apiFetch, handleResponse } from "@utils";
import { Me } from "@domain/auth/types";
import { Side } from "@domain/enrollment/types";

const BASE_URL = `${API_BASE_URL}/users`;

function updateMyName(name: string): Promise<Me> {
  return apiFetch(`${BASE_URL}/me`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  }).then(res => handleResponse(res));
}

function updateMyPreferredSide(preferredSide: Side): Promise<Me> {
  return apiFetch(`${BASE_URL}/me`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ preferredSide }),
  }).then(res => handleResponse(res));
}

export const userApi = { updateMyName, updateMyPreferredSide };
