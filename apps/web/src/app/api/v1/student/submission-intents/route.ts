import { z } from "zod";
import { apiResponseHeaders } from "@/lib/api/cors";
import { resolveBearerActor } from "@/lib/auth/bearer";
import { createAdminSupabase } from "@/lib/supabase/server";

export function OPTIONS(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  headers.set("Access-Control-Allow-Methods", "POST");
  headers.set("Access-Control-Allow-Headers", "Authorization");
  return new Response(null, { status: 204, headers });
}

export async function POST(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  const assignment = z.uuid().safeParse(new URL(request.url).searchParams.get("assignment"));
  if (!assignment.success) return Response.json({ code: "INVALID_ASSIGNMENT" }, { status: 400, headers });
  try {
    const actor = await resolveBearerActor(request);
    if (!actor) return Response.json({ code: "UNAUTHENTICATED" }, { status: 401, headers });
    if (actor.role !== "student") return Response.json({ code: "FORBIDDEN" }, { status: 403, headers });

    const client = createAdminSupabase();
    const { data, error } = await client.rpc("prepare_submission_upload", {
      p_student_id: actor.id, p_session_id: actor.sessionId, p_assignment_id: assignment.data,
    });
    if (error || data.length !== 1) {
      return Response.json({ code: "UPLOAD_NOT_AUTHORIZED" }, { status: 409, headers });
    }
    const asset = data[0];
    const signed = await client.storage.from("edu-quarantine").createSignedUploadUrl(asset.object_path, { upsert: false });
    if (signed.error) throw new Error("Unable to sign the quarantine upload.");
    return Response.json({
      assetId: asset.asset_id,
      uploadUrl: signed.data.signedUrl,
      state: "QUARANTINE",
    }, { status: 201, headers });
  } catch {
    return Response.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503, headers });
  }
}
