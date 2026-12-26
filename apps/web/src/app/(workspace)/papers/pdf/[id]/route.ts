import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getWebActor().catch(() => null);
  if (!actor) return new Response(null, { status: 401, headers });
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new Response(null, { status: 404, headers });
  const marked = new URL(request.url).searchParams.has("marked");
  const admin = createAdminSupabase();
  const scope = { p_user_id: actor.id, p_session_id: actor.sessionId };
  const result = marked
    ? await admin.rpc("teacher_marked_pdf", { ...scope, p_record_id: id.data })
    : await admin.rpc("paper_script_download", { ...scope, p_id: id.data });
  if (result.error || !result.data) return new Response(null, { status: 404, headers });
  const file = await admin.storage.from("edu-documents").createSignedUrl(result.data, 60, {
    download: marked ? "marked-script.pdf" : "answer-script.pdf",
  });
  if (file.error) return new Response(null, { status: 503, headers });
  return new Response(null, { status: 302, headers: { ...headers, Location: file.data.signedUrl } });
}
