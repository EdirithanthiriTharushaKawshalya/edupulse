"use server";

import { revalidatePath } from "next/cache";
import { getWebActor } from "@/lib/auth/web-session";
import { confirmManualPayment } from "./confirm-manual-payment";
import { supabaseManualPaymentStore } from "./supabase-store";

export async function recordDashboardPayment(_state: { message: string; success?: boolean }, form: FormData) {
  try {
    const actor = await getWebActor();
    if (!actor || actor.role !== "teacher") return { message: "Teacher access is required." };
    await confirmManualPayment(actor, {
      obligationId: form.get("obligationId"),
      requestId: form.get("requestId"),
      amountInCents: Number(form.get("amountInCents")),
      paidOn: form.get("paidOn"),
      reference: String(form.get("reference") ?? "").trim() || undefined,
    }, supabaseManualPaymentStore);
  } catch {
    return { message: "The payment was not confirmed. Verify the date and obligation before trying again." };
  }
  revalidatePath("/payments");
  revalidatePath("/dashboard/student");
  return { success: true, message: "Payment confirmed." };
}
