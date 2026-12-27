"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";

const request = z.object({ batch: z.uuid(), name: z.string().min(1).max(120), saved: z.literal("yes") });

export async function deleteUnusedBatch(_state: { message: string }, form: FormData) {
  const input = request.pick({ batch: true, name: true }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Type the batch name exactly as shown." };
  const actor = await getWebActor();
  if (actor?.role !== "teacher") return { message: "Teacher access is required." };
  const result = await createAdminSupabase().rpc("delete_unused_batch", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_batch_id: input.data.batch, p_name: input.data.name,
  });
  if (result.error) {
    if (result.error.message === "Batch name does not match") return { message: "Type the batch name exactly as shown." };
    if (result.error.code === "23503" || result.error.code === "22023") {
      return { message: "This batch has linked records or other staff. It needs the deletion request workflow." };
    }
    return { message: "The batch could not be deleted." };
  }
  for (const path of ["/teaching", "/zoom", "/payments", "/recordings", "/videos", "/dashboard/teacher"]) revalidatePath(path);
  return { message: "Unused batch deleted." };
}

export async function requestBatchDeletion(_state: { message: string }, form: FormData) {
  const input = request.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Confirm you saved the workbook and type the batch name exactly." };
  const actor = await getWebActor();
  if (actor?.role !== "teacher") return { message: "Teacher access is required." };
  const { batch, name } = input.data;
  const result = await createAdminSupabase().rpc("request_batch_deletion", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_batch_id: batch, p_name: name,
  });
  if (result.error) {
    if (result.error.message === "Export required") return { message: "Download the Excel workbook first." };
    if (result.error.message === "Batch name does not match") return { message: "Type the batch name exactly as shown." };
    if (result.error.message === "A new batch must first start") return { message: "The batch must end and a new batch must start before you can request deletion." };
    return { message: "The deletion request could not be saved." };
  }
  revalidatePath("/teaching");
  revalidatePath("/batch-deletions");
  return { message: "Deletion requested. Awaiting technical administrator approval." };
}

export async function approveBatchDeletion(_state: { message: string }, form: FormData) {
  const id = z.uuid().safeParse(form.get("request"));
  const actor = await getWebActor();
  if (!id.success || actor?.role !== "technical_admin") return { message: "Technical administrator access is required." };
  const result = await createAdminSupabase().rpc("approve_batch_deletion", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_request_id: id.data,
  });
  if (result.error) return { message: "Approval could not be recorded. Check the request status." };
  revalidatePath("/batch-deletions");
  revalidatePath("/teaching");
  return { message: "Approval recorded. Permanent deletion awaits the approved retention process." };
}
