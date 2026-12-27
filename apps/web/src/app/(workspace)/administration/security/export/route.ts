import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";
import { adminAudit } from "@/features/administration/schemas";

function csvCell(value: string) {
  const safe = /^[\s\p{Cf}]*[=+@-]|^[\t\r\n]/u.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const actor = await getWebActor().catch(() => null);
  if (!actor || actor.role !== "technical_admin") return new Response(null, { status: actor ? 403 : 401, headers });
  const params = new URL(request.url).searchParams;
  const query = z.string().trim().max(100).safeParse(params.get("q") ?? "");
  const page = z.coerce.number().int().min(1).max(100_000).safeParse(params.get("page") ?? 1);
  if (!query.success || !page.success) return new Response(null, { status: 400, headers });
  const result = await createAdminSupabase().rpc("technical_admin_audit", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_query: query.data, p_offset: (page.data - 1)*30,
  });
  const parsed = adminAudit.safeParse(result.data);
  if (result.error || !parsed.success) return new Response(null, { status: 503, headers });
  const rows = [["Event", "Account", "Batch", "Time"],
    ...parsed.data.slice(0,30).map((item) => [item.event_code, item.actor ?? "System", item.batch ?? "", item.created_at])];
  return new Response(rows.map((row) => row.map(csvCell).join(",")).join("\r\n"), {
    headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="edupulse-audit.csv"' },
  });
}
