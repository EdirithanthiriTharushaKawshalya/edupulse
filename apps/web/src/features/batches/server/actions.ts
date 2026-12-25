"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";
import { parseYoutubeVideoId, recordingUrl, zoomMeetingUrl } from "@edupulse/validation";

const batch = z.object({
  id: z.uuid(), name: z.string().trim().min(1).max(120), startsOn: z.iso.date(), endsOn: z.iso.date(),
  medium: z.enum(["si", "en"]), dueDay: z.coerce.number().int().min(1).max(31),
}).refine((value) => value.endsOn >= value.startsOn);

const classInput = z.object({
  id: z.uuid(), batchId: z.uuid(), title: z.string().trim().min(1).max(120),
  startsAt: z.string().transform((value) => `${value}:00+05:30`).pipe(z.iso.datetime({ offset: true })),
  url: z.union([zoomMeetingUrl, z.literal("")]),
  edit: z.enum(["true", "false"]),
});

export async function createBatchAction(_state: { message: string; success?: boolean }, form: FormData) {
  const input = batch.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Check the batch name, date range, language and monthly payment day." };
  try {
    const actor = await getWebActor();
    if (!actor || actor.role !== "teacher") return { message: "Teacher access is required." };
    const data = input.data;
    const result = await createAdminSupabase().rpc("create_teacher_batch", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: data.id, p_name: data.name,
      p_starts_on: data.startsOn, p_ends_on: data.endsOn, p_medium: data.medium, p_due_day: data.dueDay,
    });
    if (result.error) throw result.error;
  } catch {
    return { message: "The batch could not be created." };
  }
  revalidatePath("/teaching");
  return { message: "Batch created.", success: true };
}

export async function scheduleClassAction(_state: { message: string; success?: boolean }, form: FormData) {
  const input = classInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Enter a valid class title, start time and HTTPS Zoom meeting link." };
  try {
    const actor = await getWebActor();
    if (!actor || actor.role !== "teacher") return { message: "Teacher access is required." };
    const data = input.data;
    const result = await createAdminSupabase().rpc("save_teacher_zoom_class", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: data.id, p_batch_id: data.batchId,
      p_title: data.title, p_starts_at: data.startsAt, p_url: data.url || null, p_edit: data.edit === "true",
    });
    if (result.error) throw result.error;
  } catch {
    return { message: "The class could not be scheduled. Check that its start time is in the future and a Zoom link is available." };
  }
  revalidatePath("/teaching");
  revalidatePath("/dashboard/student");
  revalidatePath("/notifications");
  return { message: input.data.edit === "true" ? "Zoom class updated." : "Zoom class scheduled.", success: true };
}

const lessonInput = z.object({
  id: z.uuid(), batchId: z.uuid(), title: z.string().trim().min(1).max(120),
  video: z.string().trim().max(2048), publish: z.enum(["yes", "no"]),
});

export async function saveVideoLessonAction(_state: { message: string }, form: FormData) {
  const input = lessonInput.safeParse(Object.fromEntries(form));
  const videoId = input.success ? parseYoutubeVideoId(input.data.video) : undefined;
  if (!input.success || !videoId) return { message: "Enter a lesson title and a valid YouTube watch or share link." };
  try {
    const actor = await getWebActor();
    if (!actor || actor.role !== "teacher") return { message: "Teacher access is required." };
    const data = input.data;
    const result = await createAdminSupabase().rpc("save_teacher_video_lesson", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: data.id, p_batch_id: data.batchId,
      p_title: data.title, p_video_id: videoId, p_publish: data.publish === "yes",
    });
    if (result.error) return { message: "The lesson could not be saved. Check your batch access and database setup." };
    revalidatePath("/teaching");
    revalidatePath("/dashboard/student");
    return { message: data.publish === "yes" ? "Lesson published." : "Lesson saved as unpublished." };
  } catch {
    return { message: "The lesson could not be saved." };
  }
}

const recordingInput = z.object({
  id: z.uuid(), operation: z.enum(["cancel", "save", "remove"]),
  url: z.string().trim().max(2048).optional(),
  title: z.string().trim().max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  expiresOn: z.union([z.iso.date(), z.literal("")]).optional(),
});

export async function updateClassResourceAction(_state: { message: string }, form: FormData) {
  const input = recordingInput.safeParse(Object.fromEntries(form));
  if (!input.success || (input.data.operation === "save" && !recordingUrl.safeParse(input.data.url).success)) {
    return { message: "Enter a valid recording link and expiry date." };
  }
  try {
    const actor = await getWebActor();
    if (!actor || actor.role !== "teacher") return { message: "Teacher access is required." };
    const data = input.data;
    const saving = data.operation === "save";
    const result = await createAdminSupabase().rpc("update_teacher_class_resource", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: data.id, p_cancel: data.operation === "cancel",
      p_recording_url: saving ? data.url ?? null : null,
      p_recording_title: saving ? data.title || null : null,
      p_recording_description: saving ? data.description || null : null,
      p_expires_at: saving && data.expiresOn ? `${data.expiresOn}T23:59:59+05:30` : null,
    });
    if (result.error) return { message: "The class could not be updated. Check the class timing and your batch access." };
    revalidatePath("/teaching");
    revalidatePath("/dashboard/student");
    revalidatePath("/notifications");
    return { message: data.operation === "cancel" ? "Class cancelled." : saving ? "Recording saved." : "Recording removed." };
  } catch {
    return { message: "The class could not be updated." };
  }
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
