import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";
import { buildCompletedBatchWorkbook, completedBatch } from "@/features/batches/server/completed-batch-workbook";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, { params }: { params: Promise<{ batchId: string }> }) {
  const actor = await getWebActor().catch(() => null);
  if (!actor) return new Response(null, { status: 401, headers });
  if (actor.role !== "teacher") return new Response(null, { status: 403, headers });
  const batch = z.uuid().safeParse((await params).batchId);
  if (!batch.success) return new Response(null, { status: 404, headers });

  try {
    const db = createAdminSupabase();
    const args = {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_batch_id: batch.data,
    };
    const result = await db.rpc("export_completed_batch", args);
    if (result.error) return new Response("The batch report is unavailable.", { status: 503, headers });
    const parsed = completedBatch.safeParse(result.data);
    if (!parsed.success) return new Response(null, { status: result.data ? 503 : 404, headers });
    const workbook = await buildCompletedBatchWorkbook(parsed.data);
    const receipt = await db.rpc("record_batch_export", args);
    if (receipt.error) return new Response("The report could not be prepared for download.", { status: 503, headers });
    return new Response(Uint8Array.from(workbook), { headers: {
      ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="edupulse-batch-${batch.data}.xlsx"`,
    } });
  } catch {
    return new Response("The batch report is unavailable.", { status: 503, headers });
  }
}
