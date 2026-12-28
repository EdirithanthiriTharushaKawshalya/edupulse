"use client";

import { useActionState } from "react";
import { Button } from "@edupulse/ui";
import { reviewAttendanceAlertAction, saveAttendanceAction } from "@/features/classes/server/actions";

const statuses = [
  ["PRESENT", "Present"], ["ABSENT", "Absent"], ["EXCUSED", "Excused"],
  ["NOT_APPLICABLE", "Not enrolled / Access suspended"],
] as const;

export function AttendanceForm({ classId, roster }: { classId: string; roster: { id: string; email: string | null; status: string | null }[] }) {
  const [state, action, pending] = useActionState(saveAttendanceAction, { message: "" });
  return (
    <form action={action} className="rounded-2xl border border-border bg-card p-5">
      <input name="classId" type="hidden" value={classId} />
      <div className="divide-y divide-border">
        {roster.map((student) => <label key={student.id} className="grid min-w-0 gap-2 py-3 text-sm sm:grid-cols-2 sm:items-center">
          <span className="break-all">{student.email ?? "Student account"}</span>
          <select name={`attendance-${student.id}`} defaultValue={student.status ?? ""} className="min-h-11 min-w-0 w-full rounded-lg border border-border bg-card px-3">
            <option value="">Unmarked</option>
            {statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>)}
      </div>
      <Button type="submit" disabled={pending} className="mt-4">{pending ? "Saving..." : "Save attendance"}</Button>
      {state.message && <p className="mt-2 text-sm" role="status">{state.message}</p>}
    </form>
  );
}

export function ReviewAttendanceAlertForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(reviewAttendanceAlertAction, { message: "" });
  return (
    <form action={action} className="mt-4 grid gap-2">
      <input type="hidden" name="id" value={id} />
      <label className="grid gap-1 text-sm">Follow-up note (optional)
        <textarea name="note" maxLength={1000} className="rounded-lg border border-border p-2" />
      </label>
      <Button type="submit" disabled={pending} className="w-fit">Mark reviewed</Button>
      {state.message && <p className="text-sm" role="status">{state.message}</p>}
    </form>
  );
}
