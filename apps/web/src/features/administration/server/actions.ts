"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";

const localTime = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
  .transform((value) => `${value}:00+05:30`).pipe(z.iso.datetime({ offset: true }));
const title = z.string().trim().min(1).max(120);
const body = z.string().trim().min(1).max(1600);
const maintenance = z.object({
  id: z.uuid(), title, body, start: localTime, end: localTime, emergency: z.literal("on").optional(),
});
const evidence = z.object({
  id: z.uuid(), kind: z.enum(["BACKUP", "RESTORE_TEST"]), outcome: z.enum(["SUCCEEDED", "FAILED"]),
  completed: localTime, reference: z.string().trim().min(1).max(160),
});
const incident = z.object({ id: z.uuid(), title, body, severity: z.enum(["CRITICAL", "HIGH", "NORMAL"]) });
const update = z.object({ id: z.uuid(), incident: z.uuid(), body, resolve: z.literal("on").optional() });

type State = { message: string; nextId?: string };

async function adminScope() {
  const actor = await getWebActor();
  return actor?.role === "technical_admin" ? { p_user_id: actor.id, p_session_id: actor.sessionId } : null;
}

function saved(message: string) {
  revalidatePath("/dashboard/technical_admin");
  revalidatePath("/administration/operations");
  return { message, nextId: randomUUID() };
}

export async function endManagedSession(_state: State, form: FormData): Promise<State> {
  const scope = await adminScope();
  const id = z.uuid().safeParse(form.get("session"));
  if (!scope || !id.success || form.get("confirm") !== "on") return { message: "Confirm which session you want to end." };
  const result = await createAdminSupabase().rpc("technical_admin_end_session", { ...scope, p_target: id.data });
  if (result.error || !result.data) return { message: "The session could not be ended. It may already be closed." };
  revalidatePath("/administration/security");
  return { message: "EduPulse session ended." };
}

export async function recordOperationsEvidence(_state: State, form: FormData): Promise<State> {
  const scope = await adminScope();
  const parsed = evidence.safeParse(Object.fromEntries(form));
  if (!scope || !parsed.success) return { message: "Enter the result, time and evidence reference." };
  const item = parsed.data;
  const result = await createAdminSupabase().rpc("technical_admin_record_evidence", {
    ...scope, p_id: item.id, p_kind: item.kind, p_outcome: item.outcome, p_completed_at: item.completed, p_reference: item.reference,
  });
  if (result.error) return { message: "Could not record the result. Check the completion time." };
  revalidatePath("/notifications");
  return saved("Result recorded.");
}

export async function announceMaintenance(_state: State, form: FormData): Promise<State> {
  const scope = await adminScope();
  const parsed = maintenance.safeParse(Object.fromEntries(form));
  if (!scope || !parsed.success) return { message: "Enter the notice and maintenance start and end times." };
  const item = parsed.data;
  if (Date.parse(item.end)<=Date.parse(item.start) || form.get("confirm") !== "on") {
    return { message: "Confirm the announcement and enter an end time after the start time." };
  }
  const result = await createAdminSupabase().rpc("technical_admin_announce_maintenance", {
    ...scope, p_id: item.id, p_title: item.title, p_message: item.body,
    p_start: item.start, p_end: item.end, p_emergency: Boolean(item.emergency),
  });
  if (result.error?.code === "22023") return { message: "Check the 48-hour notice, scheduled classes and paper deadlines, or the emergency window." };
  if (result.error) return { message: "Could not announce maintenance." };
  revalidatePath("/notifications");
  return saved("Maintenance notice published in EduPulse.");
}

export async function recordIncident(_state: State, form: FormData): Promise<State> {
  const scope = await adminScope();
  const parsed = incident.safeParse(Object.fromEntries(form));
  if (!scope || !parsed.success) return { message: "Enter the incident title, severity and details." };
  const item = parsed.data;
  const result = await createAdminSupabase().rpc("technical_admin_record_incident", {
    ...scope, p_id: item.id, p_title: item.title, p_severity: item.severity, p_body: item.body,
  });
  return result.error ? { message: "Could not record the incident." } : saved("Incident recorded.");
}

export async function updateIncident(_state: State, form: FormData): Promise<State> {
  const scope = await adminScope();
  const parsed = update.safeParse(Object.fromEntries(form));
  if (!scope || !parsed.success) return { message: "Enter an incident update." };
  const item = parsed.data;
  const result = await createAdminSupabase().rpc("technical_admin_update_incident", {
    ...scope, p_id: item.id, p_incident_id: item.incident, p_body: item.body, p_resolve: Boolean(item.resolve),
  });
  return result.error ? { message: "Could not update the incident. Check whether it is still open." }
    : saved(item.resolve ? "Incident resolved." : "Update recorded.");
}
