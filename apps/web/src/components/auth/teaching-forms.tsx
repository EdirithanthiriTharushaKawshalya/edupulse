"use client";

import { useActionState } from "react";
import { Button } from "@edupulse/ui";
import { createBatchAction, scheduleClassAction } from "@/features/batches/server/actions";

const field = "min-h-11 rounded-lg border border-border px-3";

export function CreateBatchForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(createBatchAction, { message: "" });
  return (
    <form action={action} className="grid gap-3">
      <input name="id" type="hidden" value={id} />
      <label className="grid gap-1 text-sm">Batch name<input className={field} name="name" maxLength={120} required /></label>
      <label className="grid gap-1 text-sm">Start date<input className={field} name="startsOn" type="date" required /></label>
      <label className="grid gap-1 text-sm">End date<input className={field} name="endsOn" type="date" required /></label>
      <label className="grid gap-1 text-sm">Language<select className={field} name="medium"><option value="si">Sinhala</option><option value="en">English</option></select></label>
      <label className="grid gap-1 text-sm">Monthly payment day<input className={field} name="dueDay" type="number" min="1" max="31" required /></label>
      <Button type="submit" disabled={pending}>{pending ? "Saving..." : "Create batch"}</Button>
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}

export function ScheduleClassForm({ id, batchId }: { id: string; batchId: string }) {
  const [state, action, pending] = useActionState(scheduleClassAction, { message: "" });
  return (
    <form action={action} className="mt-3 grid gap-3">
      <input name="id" type="hidden" value={id} />
      <input name="batchId" type="hidden" value={batchId} />
      <label className="grid gap-1 text-sm">Class title<input className={field} name="title" maxLength={120} required /></label>
      <label className="grid gap-1 text-sm">Starts in Asia/Colombo<input className={field} type="datetime-local" name="startsAt" required /></label>
      <label className="grid gap-1 text-sm">Zoom meeting URL<input className={field} type="url" name="url" required /></label>
      <Button type="submit" disabled={pending}>{pending ? "Scheduling..." : "Schedule class"}</Button>
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}
