"use client";

import { useActionState } from "react";
import { Button } from "@edupulse/ui";
import { approveBatchDeletion, deleteUnusedBatch, requestBatchDeletion } from "@/features/batches/server/deletion-actions";

export function BatchDeletionForm({ batchId, name, unused = false }: { batchId: string; name: string; unused?: boolean }) {
  const [state, action, pending] = useActionState(unused ? deleteUnusedBatch : requestBatchDeletion, { message: "" });
  return <form action={action} className="mt-3 grid max-w-lg gap-3">
    <input type="hidden" name="batch" value={batchId} />
    {!unused && <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name="saved" value="yes" required className="mt-1" />
      I saved the Excel workbook.
    </label>}
    <label className="grid gap-1 text-sm">
      Type <strong>{name}</strong> to confirm
      <input name="name" autoComplete="off" maxLength={120} required className="min-h-11 rounded-lg border border-border px-3" />
    </label>
    <Button type="submit" disabled={pending} className="web-action" data-tone="danger">{pending ? "Working..." : unused ? "Permanently delete batch" : "Request deletion"}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}

export function ApproveBatchDeletionForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(approveBatchDeletion, { message: "" });
  return <form action={action} className="mt-3 grid gap-2">
    <input type="hidden" name="request" value={id} />
    <Button type="submit" disabled={pending} className="w-fit">Record approval</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}
