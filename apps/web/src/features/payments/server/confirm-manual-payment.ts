import { manualConfirmationSchema } from "../schemas";
import type { z } from "zod";

type ManualConfirmation = z.infer<typeof manualConfirmationSchema> & {
  source: "MANUAL";
  currency: "LKR";
  teacherId: string;
};

export interface ManualPaymentStore {
  /**
   * Authorize the teacher against the obligation's batch inside the transaction.
   * Lock the obligation, check amount, and deduplicate by request ID.
   * Record payment, satisfy the obligation, restore eligible access and audit atomically.
   */
  confirmManualPayment(input: ManualConfirmation): Promise<{ paymentId: string }>;
}

export async function confirmManualPayment(
  actor: { id: string; role: string },
  input: unknown,
  store: ManualPaymentStore,
) {
  if (actor.role !== "teacher") {
    throw new Error("Teacher authorization is required to confirm a payment.");
  }

  return store.confirmManualPayment({
    ...manualConfirmationSchema.parse(input),
    source: "MANUAL",
    currency: "LKR",
    teacherId: actor.id,
  });
}
