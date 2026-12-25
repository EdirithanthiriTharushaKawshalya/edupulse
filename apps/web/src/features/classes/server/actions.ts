"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attendanceStatus } from "@edupulse/validation";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";

const attendanceInput = z.object({
  classId: z.uuid(),
  records: z.array(z.object({ id: z.uuid(), status: attendanceStatus })).min(1).max(250),
});

export async function saveAttendanceAction(_state: { message: string }, form: FormData) {
  const input = attendanceInput.safeParse({
    classId: form.get("classId"),
    records: [...form].filter(([name, value]) => name.startsWith("attendance-") && value !== "")
      .map(([name, value]) => ({ id: name.slice("attendance-".length), status: value })),
  });
  if (!input.success) return { message: "Select at least one attendance status before saving." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("save_class_attendance", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_class_id: input.data.classId, p_records: input.data.records,
    });
    if (result.error) return { message: "Attendance could not be saved for this class." };
    revalidatePath(`/teaching/attendance/${input.data.classId}`);
    revalidatePath("/teaching/attention");
    revalidatePath("/dashboard/student");
    return { message: "Attendance saved." };
  } catch {
    return { message: "Attendance could not be saved." };
  }
}

const reviewInput = z.object({ id: z.uuid(), note: z.string().trim().max(1000) });

export async function reviewAttendanceAlertAction(_state: { message: string }, form: FormData) {
  const input = reviewInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Enter a follow-up note of up to 1,000 characters." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("review_attendance_alert", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: input.data.id, p_note: input.data.note,
    });
    if (result.error) return { message: "This alert could not be reviewed." };
    revalidatePath("/teaching/attention");
    return { message: "Alert reviewed." };
  } catch {
    return { message: "This alert could not be reviewed." };
  }
}
