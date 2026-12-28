import { z } from "zod";
import { apiResponseHeaders } from "@/lib/api/cors";
import { resolveBearerActor } from "@/lib/auth/bearer";
import { issueQuarantineIntent } from "@/features/submissions/server/intent";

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

    const intent = await issueQuarantineIntent(actor, assignment.data);
    if (!intent) return Response.json({ code: "UPLOAD_NOT_AUTHORIZED" }, { status: 409, headers });
    if (intent.state === "FINALIZED") return Response.json({ code: "SUBMISSION_FINALIZED" }, { status: 409, headers });
    return Response.json(intent, { status: 201, headers });
  } catch {
    return Response.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503, headers });
  }
}
