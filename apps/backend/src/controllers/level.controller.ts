import { Request, Response } from "express";
import { listActiveLevels } from "../lib/levels";

// Níveis ativos na ordem do mais fraco pro mais forte. É a única fonte da
// lista: o front monta os seletores e a ordem a partir daqui.
export async function listLevels(_req: Request, res: Response) {
  res.json(await listActiveLevels());
}
