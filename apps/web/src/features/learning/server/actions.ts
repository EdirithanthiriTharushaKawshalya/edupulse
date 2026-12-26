"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseYoutubeVideoId } from "@edupulse/validation";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";

const input = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("remove"), id: z.uuid() }),
  z.object({
    operation: z.enum(["publish", "draft"]), id: z.uuid(),
    title: z.string().trim().min(1).max(120), video: z.string().trim().min(1).max(2048),
    batches: z.array(z.uuid()).min(1).max(100),
  }),
]);

export async function manageVideoLessonAction(_state: { message: string }, form: FormData) {
  const data = input.safeParse({ ...Object.fromEntries(form), batches: form.getAll("batches") });
  if (!data.success) return { message: "Enter a title and YouTube link, and select at least one batch." };
  const command = data.data;
  const fields = command.operation === "remove" ? null : command;
  const videoId = fields ? parseYoutubeVideoId(fields.video) : "";
  if (fields && !videoId) return { message: "Enter a valid YouTube watch or share link." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("manage_video_lesson", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: command.id,
      p_title: fields?.title ?? "", p_video_id: videoId ?? "", p_batches: fields?.batches ?? [],
      p_publish: command.operation === "publish", p_remove: command.operation === "remove",
    });
    if (result.error?.code === "PGRST202") return { message: "Video uploads are not configured for this database. Ask your administrator to apply the video library migration." };
    if (result.error?.code === "42501") return { message: "This lesson or one of the selected batches is outside your teaching access." };
    if (result.error) return { message: "The video library could not save this lesson. Try again." };
    revalidatePath("/videos");
    revalidatePath("/dashboard/student");
    revalidatePath("/teaching");
    return { message: command.operation === "remove" ? "Lesson removed from EduPulse."
      : command.operation === "publish" ? "Lesson published to the selected batches." : "Lesson saved as a draft." };
  } catch {
    return { message: "The video library could not be updated." };
  }
}
