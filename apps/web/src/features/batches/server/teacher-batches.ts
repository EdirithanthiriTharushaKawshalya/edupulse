import "server-only";
import { z } from "zod";
import { createAdminSupabase } from "@/lib/supabase/server";

const dateTime = z.iso.datetime({ offset: true });
const teacherZoomClass = z.object({
  id: z.uuid(), title: z.string(), starts_at: dateTime,
  state: z.enum(["CANCELLED", "UPCOMING", "LIVE", "FINISHED"]).default("UPCOMING"),
  meeting_url: z.string().nullish(), override_url: z.string().nullish(),
  recording_url: z.string().nullish(), recording_title: z.string().nullish(),
  recording_description: z.string().nullish(), recording_expires_at: dateTime.nullish(),
});

export const teacherBatchList = z.array(z.object({
  id: z.uuid(), name: z.string(), startsOn: z.iso.date(), endsOn: z.iso.date(), medium: z.enum(["en", "si"]),
  grade: z.number().int().nullish(), dueDay: z.number().int().optional(), students: z.number().int(), defaultZoomUrl: z.string().nullish(),
  learningAccessUntil: z.iso.date().nullish(), defaultLearningExpiry: z.iso.date().optional(),
  classes: z.array(teacherZoomClass),
}));

export async function getTeacherBatches(actor: { id: string; sessionId: string }) {
  const result = await createAdminSupabase().rpc("list_teacher_batches", { p_user_id: actor.id, p_session_id: actor.sessionId });
  const parsed = teacherBatchList.safeParse(result.data);
  return !result.error && parsed.success ? parsed.data : null;
}

export async function getTeacherUpcomingZoomSession(actor: { id: string; sessionId: string }, batchId: string, classId: string) {
  const result = await createAdminSupabase().rpc("teacher_upcoming_zoom_session", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_batch_id: batchId, p_class_id: classId,
  });
  const parsed = teacherZoomClass.safeParse(result.data);
  return !result.error && parsed.success ? parsed.data : null;
}
