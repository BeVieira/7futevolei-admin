import { z } from "zod";

// Id de um nível da tabela `Level`. Se existe (e está ativo) quem confere é
// `requireActiveLevel`, no serviço.
export const levelIdSchema = z.number().int().positive();
