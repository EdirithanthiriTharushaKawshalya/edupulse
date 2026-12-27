import { studentVideoLibrary, videoLibraryPageSize, videoLibraryQuery } from "@edupulse/validation";
import { apiResponseHeaders } from "@/lib/api/cors";
import { resolveBearerActor } from "@/lib/auth/bearer";
import { createAdminSupabase } from "@/lib/supabase/server";

export function OPTIONS(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  headers.set("Access-Control-Allow-Methods", "GET");
  headers.set("Access-Control-Allow-Headers", "Authorization");
  return new Response(null, { status: 204, headers });
}

export async function GET(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  headers.set("Cache-Control", "private, no-store");
  try {
    const actor = await resolveBearerActor(request);
    if (!actor || actor.role !== "student") return Response.json({ code: "UNAUTHENTICATED" }, { status: 401, headers });
    const query = videoLibraryQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return Response.json({ code: "INVALID_QUERY" }, { status: 400, headers });
    const db = createAdminSupabase();
    const args = {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_query: query.data.q,
      p_offset: (query.data.page - 1) * videoLibraryPageSize,
    };
    const [result, drive] = await Promise.all([db.rpc("video_library", args), db.rpc("drive_lesson_library", args)]);
    const legacy = studentVideoLibrary.safeParse(result.data);
    const parsed = studentVideoLibrary.safeParse({ items: legacy.success ? legacy.data.items : [], driveItems: drive.data });
    if (!drive.error && parsed.success) return Response.json(parsed.data, { headers });
  } catch {
    return Response.json({ code: "VIDEOS_UNAVAILABLE" }, { status: 503, headers });
  }
  return Response.json({ code: "VIDEOS_UNAVAILABLE" }, { status: 503, headers });
}
