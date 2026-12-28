"use client";

import { useActionState } from "react";
import { handleRecoveryRequest } from "@/features/administration/server/recovery-actions";

export function HandleRecoveryRequest({ id }: { id: string }) {
  const [state, action, pending] = useActionState(handleRecoveryRequest, { message: "" });
  return <form action={action} className="mt-3 grid justify-items-start gap-2">
    <input name="id" type="hidden" value={id} />
    <button className="web-action" data-tone="positive" type="submit" disabled={pending}>
      {pending ? "Saving..." : "Mark as handled"}
    </button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}
