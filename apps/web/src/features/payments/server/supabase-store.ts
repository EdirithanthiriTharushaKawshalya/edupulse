import "server-only";
import { createAdminSupabase } from "../../../lib/supabase/server";
import type { ManualPaymentStore } from "./confirm-manual-payment";

export const supabaseManualPaymentStore: ManualPaymentStore = {
  async confirmManualPayment(input) {
    const { data, error } = await createAdminSupabase().rpc("confirm_manual_payment", {
      p_teacher_id: input.teacherId,
      p_obligation_id: input.obligationId,
      p_request_id: input.requestId,
      p_amount_in_cents: input.amountInCents,
      p_paid_on: input.paidOn,
      p_reference: input.reference,
      p_note: input.note,
    });
    if (error || typeof data !== "string") throw new Error("Payment confirmation failed.");
    return { paymentId: data };
  },
};
