import { studentWorkspaceCommand } from "@edupulse/validation";
import { runStudentWorkspaceCommand } from "@/features/workspace/server/student-workspace";
import { apiResponseHeaders } from "@/lib/api/cors";
import { readBoundedJson } from "@/lib/api/request";
import { resolveBearerActor } from "@/lib/auth/bearer";

export function OPTIONS(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  headers.set("Access-Control-Allow-Methods", "POST");
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  return new Response(null, { status: 204, headers });
}

export async function POST(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  try {
    const actor = await resolveBearerActor(request);
    if (!actor) return Response.json({ code: "UNAUTHENTICATED" }, { status: 401, headers });
    let input: unknown;
    try {
      input = await readBoundedJson(request, 16_384);
    } catch (error) {
      return Response.json({ code: "INVALID_REQUEST" }, { status: error instanceof RangeError ? 413 : 400, headers });
    }
    const command = studentWorkspaceCommand.safeParse(input);
    if (!command.success) return Response.json({ code: "INVALID_REQUEST" }, { status: 400, headers });
    const result = await runStudentWorkspaceCommand(actor, command.data);
    if (result.status === 204) return new Response(null, { status: 204, headers });
    return Response.json(result.body, { status: result.status, headers });
  } catch {
    return Response.json({ code: "WORKSPACE_UNAVAILABLE" }, { status: 503, headers });
  }
}
