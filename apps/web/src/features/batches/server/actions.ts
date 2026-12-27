"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";
import { zoomRecordingUrl, zoomMeetingUrl } from "@edupulse/validation";

const batch = z.object({
  id: z.uuid(), name: z.string().trim().min(1).max(120), startsOn: z.iso.date(), endsOn: z.iso.date(),
  medium: z.enum(["si", "en"]), dueDay: z.coerce.number().int().min(1).max(31),
  grade: z.union([z.literal(""), z.coerce.number().int().min(1).max(13)]).optional(),
  edit: z.enum(["true", "false"]).default("false"),
}).refine((value) => value.endsOn >= value.startsOn);

const classInput = z.object({
  id: z.uuid(), batchId: z.uuid(), title: z.string().trim().min(1).max(120),
  startsAt: z.string().transform((value) => `${value}:00+05:30`).pipe(z.iso.datetime({ offset: true })),
  edit: z.enum(["true", "false"]),
});

export async function createBatchAction(_state: { message: string; success?: boolean }, form: FormData) {
  const input = batch.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Check the batch name, date range, language and monthly payment day." };
  try {
    const actor = await getWebActor();
    if (!actor || actor.role !== "teacher") return { message: "Teacher access is required." };
    const data = input.data;
    const result = await createAdminSupabase().rpc("save_teacher_batch_details", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: data.id, p_name: data.name,
      p_starts_on: data.startsOn, p_ends_on: data.endsOn, p_medium: data.medium, p_due_day: data.dueDay, p_grade: data.grade || null, p_edit: data.edit === "true",
    });
    if (result.error) throw result.error;
  } catch {
    return { message: "The batch could not be saved. Check the dates and your access to this batch." };
  }
  revalidatePath("/teaching");
  revalidatePath("/zoom");
  return { message: input.data.edit === "true" ? "Batch updated." : "Batch created.", success: true };
}

export async function scheduleClassAction(_state: { message: string; success?: boolean }, form: FormData) {
  const input = classInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Enter a valid class title and start time." };
  try {
    const actor = await getWebActor();
    if (!actor || actor.role !== "teacher") return { message: "Teacher access is required." };
    const data = input.data;
    const result = await createAdminSupabase().rpc("save_teacher_class_plan", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: data.id, p_batch_id: data.batchId,
      p_title: data.title, p_starts_at: data.startsAt, p_edit: data.edit === "true",
    });
    if (result.error) throw result.error;
  } catch {
    return { message: "The class could not be saved. Check that its start time is in the future." };
  }
  revalidatePath("/teaching");
  revalidatePath("/zoom");
  revalidatePath("/dashboard/student");
  revalidatePath("/notifications");
  return { message: input.data.edit === "true" ? "Class updated." : "Class planned. Open Zoom to share its meeting link.", success: true };
}

export async function publishZoomLinkAction(_state: { message: string }, form: FormData) {
  const input = z.object({ id: z.uuid(), batchId: z.uuid(), url: z.union([zoomMeetingUrl, z.literal("")]) })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Choose a class and enter a valid Zoom meeting link." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("publish_teacher_zoom_link", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: input.data.id,
      p_batch_id: input.data.batchId, p_url: input.data.url || null,
    });
    if (result.error) return { message: "The Zoom link could not be shared. Check the class, batch, and recurring link settings." };
    revalidatePath("/teaching");
    revalidatePath("/zoom");
    revalidatePath("/dashboard/student");
    revalidatePath("/notifications");
    return { message: "Zoom link shared with this batch." };
  } catch {
    return { message: "The Zoom link could not be shared." };
  }
}

const recordingInput = z.object({
  id: z.uuid(), operation: z.enum(["cancel", "save", "remove"]),
  url: z.string().trim().max(2048).optional(),
  title: z.string().trim().max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  expiresOn: z.union([z.iso.date(), z.literal("")]).optional(),
  returnToLibrary: z.literal("true").optional(),
});

export async function updateClassResourceAction(_state: { message: string }, form: FormData) {
  const input = recordingInput.safeParse(Object.fromEntries(form));
  if (!input.success || (input.data.operation === "save" && !zoomRecordingUrl.safeParse(input.data.url).success)) {
    return { message: "Enter a Zoom recording share link and a valid expiry date." };
  }
  try {
    const actor = await getWebActor();
    if (!actor || actor.role !== "teacher") return { message: "Teacher access is required." };
    const data = input.data;
    const saving = data.operation === "save";
    const db = createAdminSupabase();
    const scope = { p_user_id: actor.id, p_session_id: actor.sessionId, p_id: data.id };
    const result = data.operation === "cancel"
      ? await db.rpc("save_monthly_class_resource", {
          ...scope, p_cancel: true, p_recording_url: null, p_recording_title: null,
          p_recording_description: null, p_expires_at: null, p_installment: null,
        })
      : await db.rpc("save_zoom_recording", {
          ...scope, p_url: saving ? new URL(data.url!).toString() : null,
          p_title: saving ? data.title || null : null,
          p_description: saving ? data.description || null : null,
          p_expires_at: saving && data.expiresOn ? `${data.expiresOn}T23:59:59+05:30` : null,
        });
    if (result.error) return { message: "The class could not be updated. Check the class timing and your batch access." };
    revalidatePath("/teaching");
    revalidatePath("/zoom");
    revalidatePath("/recordings");
    revalidatePath("/dashboard/student");
    revalidatePath("/notifications");
  } catch {
    return { message: "The class could not be updated." };
  }
  if (input.data.returnToLibrary && input.data.operation !== "cancel") {
    redirect(`/recordings?updated=${input.data.operation === "save" ? "saved" : "removed"}`);
  }
  return { message: input.data.operation === "cancel" ? "Class cancelled." : input.data.operation === "save" ? "Recording saved." : "Recording removed." };
}

export async function setBatchZoomAction(_state: { message: string }, form: FormData) {
  const input = z.object({ batchId: z.uuid(), url: zoomMeetingUrl }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Enter a valid recurring Zoom meeting link." };
  const actor = await getWebActor();
  if (actor?.role !== "teacher") return { message: "Teacher access is required." };
  const result = await createAdminSupabase().rpc("set_teacher_batch_zoom", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_batch_id: input.data.batchId, p_url: input.data.url,
  });
  if (result.error) return { message: "The recurring link could not be saved." };
  revalidatePath("/teaching");
  revalidatePath("/zoom");
  revalidatePath("/dashboard/student");
  revalidatePath("/notifications");
  return { message: "Recurring Zoom link saved." };
}

export async function setLearningExtensionAction(_state: { message: string }, form: FormData) {
  const input = z.object({ batchId: z.uuid(), until: z.union([z.iso.date(), z.literal("")]) }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Enter a valid extension date." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("set_teacher_learning_extension", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_batch_id: input.data.batchId, p_until: input.data.until || null,
    });
    if (result.error) return { message: "Check that the extension reaches the default expiry date or later." };
    revalidatePath("/teaching");
    revalidatePath("/dashboard/student");
    return { message: input.data.until ? "Learning access extended." : "Default expiry restored." };
  } catch {
    return { message: "The learning access date could not be saved." };
  }
}

export async function addZoomSessionAction(_state: { message: string }, form: FormData) {
  const input = z.object({
    id: z.uuid(), batch: z.uuid(), title: z.string().trim().min(1).max(120), url: zoomMeetingUrl,
    startsAt: z.string().transform((value) => `${value}:00+05:30`).pipe(z.iso.datetime({ offset: true })),
  }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Choose a batch and enter a valid start time and Zoom link." };
  const actor = await getWebActor();
  if (actor?.role !== "teacher") return { message: "Teacher access is required." };
  const data = input.data;
  if (Date.parse(data.startsAt) < Date.now() - 120_000) {
    return { message: "Choose the current time or a future start time in Sri Lanka." };
  }
  const response = await createAdminSupabase().rpc("add_zoom_session", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_id: data.id, p_batch_id: data.batch,
    p_title: data.title, p_url: data.url, p_starts_at: data.startsAt,
  });
  if (response.error?.code === "PGRST202" || response.error?.code === "42883") {
    return { message: "Zoom scheduling requires the database update. Contact your administrator." };
  }
  if (response.error?.code === "23505") return { message: "This submission was already used. Reload Zoom to schedule another session." };
  if (response.error) return { message: "Could not schedule the meeting. Check the batch and start time." };
  revalidatePath("/zoom");
  revalidatePath("/dashboard/student");
  revalidatePath("/notifications");
  redirect(`/zoom?batch=${data.batch}&view=upcoming&created=${data.id}`);
}
