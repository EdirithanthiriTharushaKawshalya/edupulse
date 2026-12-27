"use server";

import { z } from "zod";
import { apiOriginSchema } from "@edupulse/validation";
import { getWebActor } from "@/lib/auth/web-session";
import { getTeacherBatches } from "@/features/batches/server/teacher-batches";
import { createDriveRecordingUpload } from "./drive";

const upload = z.object({
  batchId: z.uuid(),
  name: z.string().trim().min(1).max(240),
  mimeType: z.enum(["video/mp4", "video/webm", "video/quicktime"]),
  bytes: z.number().int().positive().max(15_000_000_000),
});

export async function startDriveLessonUpload(input: unknown) {
  const parsed = upload.safeParse(input);
  if (!parsed.success) return { message: "Choose an MP4, WebM or MOV video within the Drive storage limit." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const { batchId, name, mimeType, bytes } = parsed.data;
    const batches = await getTeacherBatches(actor);
    if (!batches?.some(({ id }) => id === batchId)) return { message: "This batch is unavailable for upload." };
    const origin = apiOriginSchema(process.env.NODE_ENV === "development").parse(process.env.EDUPULSE_APP_URL);
    return { uploadUrl: await createDriveRecordingUpload(name, mimeType, bytes, origin) };
  } catch {
    return { message: "Could not start the Drive upload. Check the Drive connection and available storage." };
  }
}
