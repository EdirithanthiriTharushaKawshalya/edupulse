import "server-only";
import { z } from "zod";
import { createAdminSupabase } from "@/lib/supabase/server";

const dateTime = z.iso.datetime({ offset: true });
export const teacherBatchList = z.array(z.object({
  id: z.uuid(), name: z.string(), startsOn: z.iso.date(), endsOn: z.iso.date(), medium: z.enum(["en", "si"]),
  dueDay: z.number().int().optional(), students: z.number().int(), defaultZoomUrl: z.string().nullish(),
  learningAccessUntil: z.iso.date().nullish(), defaultLearningExpiry: z.iso.date().optional(),
  classes: z.array(z.object({
    id: z.uuid(), title: z.string(), starts_at: dateTime,
    state: z.enum(["CANCELLED", "UPCOMING", "LIVE", "FINISHED"]).default("UPCOMING"),
    meeting_url: z.string().nullish(), override_url: z.string().nullish(),
    recording_url: z.string().nullish(), recording_title: z.string().nullish(),
    recording_description: z.string().nullish(), recording_expires_at: dateTime.nullish(),
  })),
}));

export async function getTeacherBatches(actor: { id: string; sessionId: string }) {
  const result = await createAdminSupabase().rpc("list_teacher_batches", { p_user_id: actor.id, p_session_id: actor.sessionId });
  const parsed = teacherBatchList.safeParse(result.data);
  return !result.error && parsed.success ? parsed.data : null;
}
