"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";

const body = z.string().trim().min(1).max(2000);
const messageInput = z.object({ id: z.uuid(), batch: z.uuid(), contact: z.uuid(), body });
const announcementInput = z.object({
  id: z.uuid(), batch: z.uuid(), student: z.union([z.uuid(), z.literal("")]).optional(),
  title: z.string().trim().min(1).max(120), body,
});

export async function sendMessageAction(_state: { message: string }, form: FormData) {
  const input = messageInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Enter a message of up to 2,000 characters." };
  try {
    const actor = await getWebActor();
    if (!actor) return { message: "Sign in again to send a message." };
    const result = await createAdminSupabase().rpc("send_direct_message", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_batch_id: input.data.batch,
      p_contact: input.data.contact, p_id: input.data.id, p_body: input.data.body,
    });
    if (!result.error) {
      revalidatePath("/messages");
      return { message: "Message sent." };
    }
  } catch {}
  return { message: "Message could not be sent. Check that this conversation is still available." };
}

export async function sendAnnouncementAction(_state: { message: string; nextId?: string }, form: FormData) {
  const input = announcementInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Choose a batch and enter a title and announcement." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("send_teacher_announcement", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_batch_id: input.data.batch,
      p_student_id: input.data.student || null, p_id: input.data.id, p_title: input.data.title, p_body: input.data.body,
    });
    if (!result.error) {
      revalidatePath("/notifications");
      revalidatePath("/messages");
      return { message: "Announcement sent.", nextId: randomUUID() };
    }
  } catch {}
  return { message: "Announcement could not be sent. Check the selected batch and its recipients." };
}
