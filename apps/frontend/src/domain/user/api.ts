import { API_BASE_URL, apiFetch, handleResponse } from "@utils";
import { Me } from "@domain/auth/types";
import { Side } from "@domain/enrollment/types";
import { PasswordResetResult, UserSearchResult } from "./types";

const BASE_URL = `${API_BASE_URL}/users`;

function searchUsers(search: string): Promise<UserSearchResult[]> {
  return apiFetch(`${BASE_URL}?search=${encodeURIComponent(search)}`).then(
    res => handleResponse(res),
  );
}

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

function setMyPhoto(file: File): Promise<Me> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch(`${BASE_URL}/me/photo`, {
    method: "PUT",
    body: formData,
  }).then(res => handleResponse(res));
}

function removeMyPhoto(): Promise<Me> {
  return apiFetch(`${BASE_URL}/me/photo`, { method: "DELETE" }).then(res =>
    handleResponse(res),
  );
}

function resetPassword(userId: number): Promise<PasswordResetResult> {
  return apiFetch(`${BASE_URL}/${userId}/reset-password`, {
    method: "POST",
  }).then(res => handleResponse(res));
}

export const userApi = {
  searchUsers,
  updateMyName,
  updateMyPreferredSide,
  setMyPhoto,
  removeMyPhoto,
  resetPassword,
};
