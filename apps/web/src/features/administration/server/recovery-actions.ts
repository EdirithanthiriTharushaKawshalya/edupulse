"use server";

import { isIP } from "node:net";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authDigest, getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";

const requestInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  message: z.string().trim().min(1).max(1000),
});
const inbox = "/administration/recovery";
type State = { message: string; success?: boolean };

export async function submitRecoveryRequest(_state: State, form: FormData): Promise<State> {
  const input = requestInput.safeParse({ email: form.get("email"), message: form.get("message") });
  if (!input.success) return { message: "Enter a valid account email and a message of up to 1,000 characters." };
  try {
    const address = process.env.VERCEL === "1" ? (await headers()).get("x-vercel-forwarded-for")?.trim() : undefined;
    const result = await createAdminSupabase().rpc("submit_account_recovery_request", {
      p_email: input.data.email,
      p_message: input.data.message,
      p_source_digest: address && isIP(address) ? authDigest("account-recovery-source", address) : null,
    });
    if (!result.error && result.data) {
      revalidatePath(inbox);
      return { success: true, message: "Your request is available to the administrator for review." };
    }
    if (!result.error) return { message: "Too many requests right now. Try again later." };
  } catch {}
  return { message: "The recovery request could not be sent. Try again later or contact your administrator directly." };
}

export async function handleRecoveryRequest(_state: State, form: FormData): Promise<State> {
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { message: "This request is unavailable." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "technical_admin") return { message: "Technical administrator access is required." };
    const result = await createAdminSupabase().rpc("handle_account_recovery_request", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_request_id: id.data,
    });
    if (!result.error && result.data) {
      revalidatePath(inbox);
      return { success: true, message: "Request marked handled." };
    }
  } catch {}
  return { message: "The request could not be updated." };
}
