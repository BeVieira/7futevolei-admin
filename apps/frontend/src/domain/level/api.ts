import { API_BASE_URL, apiFetch, handleResponse } from "@utils";
import { Level } from "./types";

const BASE_URL = `${API_BASE_URL}/levels`;

function listLevels(): Promise<Level[]> {
  return apiFetch(BASE_URL).then(res => handleResponse(res));
}

export const levelApi = { listLevels };
