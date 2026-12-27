"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseDriveRecordingId } from "@edupulse/validation";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";
import { validateDriveRecording } from "./drive";

const input = z.object({
  id: z.uuid(), batch: z.uuid().optional(), title: z.string().trim().min(1).max(120).optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), url: z.string().max(2048).optional(),
  operation: z.enum(["save", "remove"]),
});

export async function saveDriveLessonAction(_state: { message: string }, form: FormData) {
  const parsed = input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: "Check the title, batch, month and Drive link." };
  const data = parsed.data;
  const removing = data.operation === "remove";
  const fileId = data.url ? parseDriveRecordingId(data.url) : null;
  if (!removing && (!fileId || !data.title || !data.batch || !data.month)) {
    return { message: "Enter the title, batch, billing month and Google Drive file link." };
  }
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    if (!removing && fileId && !await validateDriveRecording(fileId)) {
      return { message: "Use a video from the restricted Drive folder connected to EduBuzz." };
    }
    const result = await createAdminSupabase().rpc("save_drive_lesson", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: data.id, p_batch: data.batch ?? null,
      p_title: data.title ?? null, p_month: data.month ? `${data.month}-01` : null, p_file: fileId, p_remove: removing,
    });
    if (result.error) return { message: "The lesson could not be saved. Check batch access and whether the Drive file is already in use." };
    revalidatePath("/videos");
    revalidatePath("/dashboard/student");
    return { message: removing ? "Lesson removed." : "Lesson saved. Drive access will sync automatically." };
  } catch {
    return { message: "The lesson could not be saved. Check the Drive connection." };
  }
}
