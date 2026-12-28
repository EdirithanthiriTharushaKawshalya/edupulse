"use client";

import { useActionState } from "react";
import { Button } from "@edupulse/ui";
import { recordDashboardPayment } from "@/features/payments/server/dashboard-payment";

export function PaymentForm({ id, cents, requestId }: { id: string; cents: number; requestId: string }) {
  const [state, action, pending] = useActionState(recordDashboardPayment, { message: "" });
  return (
    <details className="mt-3">
      <summary className="cursor-pointer font-medium text-emerald-800">Record verified payment</summary>
      <form action={action} className="mt-3 grid gap-3">
        <input type="hidden" name="obligationId" value={id} />
        <input type="hidden" name="amountInCents" value={cents} />
        <input type="hidden" name="requestId" value={requestId} />
        <label className="grid gap-1 text-sm">Payment date<input className="rounded border border-border p-2" type="date" name="paidOn" required /></label>
        <label className="grid gap-1 text-sm">Reference (optional)<input className="rounded border border-border p-2" name="reference" maxLength={120} /></label>
        <Button type="submit" disabled={pending || state.success}>{pending ? "Confirming..." : "Confirm payment"}</Button>
        {state.message && <p role="status" className="text-sm">{state.message}</p>}
      </form>
    </details>
  );
}
