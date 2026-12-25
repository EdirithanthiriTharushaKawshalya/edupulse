"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";
import { zoomMeetingUrl } from "@/features/learning/domain/media";

const batch = z.object({
  id: z.uuid(), name: z.string().trim().min(1).max(120), startsOn: z.iso.date(), endsOn: z.iso.date(),
  medium: z.enum(["si", "en"]), dueDay: z.coerce.number().int().min(1).max(31),
}).refine((value) => value.endsOn >= value.startsOn);

const classInput = z.object({
  id: z.uuid(), batchId: z.uuid(), title: z.string().trim().min(1).max(120),
  startsAt: z.string().transform((value) => `${value}:00+05:30`).pipe(z.iso.datetime({ offset: true })),
  url: zoomMeetingUrl,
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
    const result = await createAdminSupabase().rpc("schedule_teacher_class", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: data.id, p_batch_id: data.batchId,
      p_title: data.title, p_starts_at: data.startsAt, p_meeting_url: data.url,
    });
    if (result.error) throw result.error;
  } catch {
    return { message: "The class could not be scheduled. Check that its start time is in the future." };
  }
  revalidatePath("/teaching");
  return { message: "Zoom class scheduled.", success: true };
}
