import { z } from "zod";

export const manualConfirmationSchema = z.strictObject({
  obligationId: z.uuid(),
  requestId: z.uuid(),
  amountInCents: z.number().int().positive().max(9_999_999_999),
  paidOn: z.iso.date(),
  reference: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().min(1).max(1000).optional(),
});
