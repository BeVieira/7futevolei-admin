import { z } from "zod";

// Códigos de aparelho de convidado guardados no navegador (ver
// `createGuestDeviceToken`). O limite só segura um payload absurdo.
export const guestDeviceTokensSchema = z.object({
  deviceTokens: z.array(z.string().min(1).max(100)).min(1).max(100),
});
