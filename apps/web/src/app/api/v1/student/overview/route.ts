import { z } from "zod";
import { studentOverviewSchema } from "@edupulse/validation";
import { apiResponseHeaders } from "@/lib/api/cors";
import { resolveBearerActor } from "@/lib/auth/bearer";
import { createAdminSupabase } from "@/lib/supabase/server";

export function OPTIONS(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403, headers: { Vary: "Origin", "Cache-Control": "no-store" } });
  headers.set("Access-Control-Allow-Methods", "GET");
  headers.set("Access-Control-Allow-Headers", "Authorization");
  return new Response(null, { status: 204, headers });
}

export async function GET(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403, headers: { Vary: "Origin", "Cache-Control": "no-store" } });
  const batch = z.uuid().safeParse(new URL(request.url).searchParams.get("batch"));
  if (!batch.success) return Response.json({ code: "INVALID_BATCH" }, { status: 400, headers });
  try {
    const actor = await resolveBearerActor(request);
    if (!actor) return Response.json({ code: "UNAUTHENTICATED" }, { status: 401, headers });
    if (actor.role !== "student") return Response.json({ code: "FORBIDDEN" }, { status: 403, headers });

    const { data, error } = await createAdminSupabase().rpc("student_overview", {
      p_student_id: actor.id, p_session_id: actor.sessionId, p_batch_id: batch.data,
    });
    if (error) throw new Error("Could not load student overview.");
    if (!data) return Response.json({ code: "NOT_FOUND" }, { status: 404, headers });
    return Response.json(studentOverviewSchema.parse(data), { headers });
  } catch {
    return Response.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503, headers });
  }
}
