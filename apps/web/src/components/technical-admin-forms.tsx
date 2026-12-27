"use client";

import { useActionState } from "react";
import { Button } from "@edupulse/ui";
import {
  announceMaintenance, endManagedSession, recordIncident, recordOperationsEvidence, updateIncident,
} from "@/features/administration/server/actions";

const field = "min-h-11 rounded-lg border border-border bg-card px-3";
const area = "rounded-lg border border-border bg-card p-2";
const form = "mt-3 grid max-w-xl gap-3 text-sm";

export function EndManagedSession({ id }: { id: string }) {
  const [state, action, pending] = useActionState(endManagedSession, { message: "" });
  return <form action={action} className="mt-2 grid gap-2 text-sm">
    <input type="hidden" name="session" value={id} />
    <label className="flex gap-2"><input type="checkbox" name="confirm" required />Confirm ending this session</label>
    <Button type="submit" disabled={pending} className="w-fit">End session</Button>
    {state.message && <p role="status">{state.message}</p>}
  </form>;
}

export function OperationsEvidenceForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(recordOperationsEvidence, { message: "" });
  return <form action={action} className={form}>
    <input type="hidden" name="id" value={state.nextId ?? id} />
    <label className="grid gap-1">Operation<select name="kind" className={field}><option value="BACKUP">Backup</option><option value="RESTORE_TEST">Restore test</option></select></label>
    <label className="grid gap-1">Outcome<select name="outcome" className={field}><option value="SUCCEEDED">Succeeded</option><option value="FAILED">Failed</option></select></label>
    <label className="grid gap-1">Completion time (Sri Lanka)<input name="completed" className={field} type="datetime-local" required /></label>
    <label className="grid gap-1">Evidence reference<input name="reference" className={field} maxLength={160} required placeholder="Backup job or restore report reference" /></label>
    <Button type="submit" disabled={pending} className="w-fit">Record outcome</Button>
    {state.message && <p role="status">{state.message}</p>}
  </form>;
}

export function MaintenanceForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(announceMaintenance, { message: "" });
  return <form action={action} className={form}>
    <input type="hidden" name="id" value={state.nextId ?? id} />
    <label className="grid gap-1">Notice title<input name="title" className={field} maxLength={120} required /></label>
    <label className="grid gap-1">Message<textarea name="body" className={area} rows={3} maxLength={1600} required /></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1">Starts (Sri Lanka)<input name="start" className={field} type="datetime-local" required /></label>
      <label className="grid gap-1">Ends (Sri Lanka)<input name="end" className={field} type="datetime-local" required /></label>
    </div>
    <label className="flex gap-2"><input type="checkbox" name="emergency" />Emergency maintenance</label>
    <label className="flex gap-2"><input type="checkbox" name="confirm" required />Publish this notice to all EduPulse accounts</label>
    <Button type="submit" disabled={pending} className="w-fit">Announce maintenance</Button>
    {state.message && <p role="status">{state.message}</p>}
  </form>;
}

export function IncidentForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(recordIncident, { message: "" });
  return <form action={action} className={form}>
    <input type="hidden" name="id" value={state.nextId ?? id} />
    <label className="grid gap-1">Incident title<input name="title" className={field} maxLength={120} required /></label>
    <label className="grid gap-1">Severity<select name="severity" className={field} defaultValue="NORMAL">
      <option value="NORMAL">Normal</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option>
    </select></label>
    <label className="grid gap-1">What happened<textarea name="body" className={area} rows={3} maxLength={1600} required /></label>
    <Button type="submit" disabled={pending} className="w-fit">Record incident</Button>
    {state.message && <p role="status">{state.message}</p>}
  </form>;
}

export function IncidentUpdateForm({ incident, id }: { incident: string; id: string }) {
  const [state, action, pending] = useActionState(updateIncident, { message: "" });
  return <form action={action} className={form}>
    <input type="hidden" name="id" value={state.nextId ?? id} />
    <input type="hidden" name="incident" value={incident} />
    <label className="grid gap-1">Progress or resolution<textarea name="body" className={area} rows={3} maxLength={1600} required /></label>
    <label className="flex gap-2"><input type="checkbox" name="resolve" />Mark incident resolved</label>
    <Button type="submit" disabled={pending} className="w-fit">Save update</Button>
    {state.message && <p role="status">{state.message}</p>}
  </form>;
}
