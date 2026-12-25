import { z } from "zod";
import { apiResponseHeaders } from "@/lib/api/cors";
import { readBoundedJson } from "@/lib/api/request";
import { resolveBearerActor } from "@/lib/auth/bearer";
import { createAdminSupabase } from "@/lib/supabase/server";

const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("start"), assignmentId: z.uuid(), type: z.enum(["INITIAL", "FINAL"]) }),
  z.strictObject({ action: z.literal("load"), attemptId: z.uuid() }),
  z.strictObject({
    action: z.literal("answer"), attemptId: z.uuid(), questionId: z.uuid(),
    optionId: z.uuid().nullable(), position: z.number().int().min(1).max(10),
  }),
  z.strictObject({ action: z.literal("submit"), attemptId: z.uuid(), acknowledgeUnanswered: z.boolean() }),
]);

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
    if (actor.role !== "student") return Response.json({ code: "FORBIDDEN" }, { status: 403, headers });
    const input = command.parse(await readBoundedJson(request));
    const identity = { p_user_id: actor.id, p_session_id: actor.sessionId };
    const client = createAdminSupabase();
    if (input.action === "start") {
      const start = await client.rpc("start_mcq_attempt", {
        ...identity, p_assignment_id: input.assignmentId, p_type: input.type,
      });
      if (start.error) return Response.json({ code: "MCQ_NOT_AVAILABLE" }, { status: 409, headers });
      return Response.json({ attemptId: start.data }, { headers });
    }

    const attempt = { ...identity, p_attempt_id: input.attemptId };
    if (input.action === "load") {
      const result = await client.rpc("view_mcq_attempt", attempt);
      if (result.error) return Response.json({ code: "MCQ_NOT_AVAILABLE" }, { status: 404, headers });
      return Response.json(result.data, { headers });
    }
    if (input.action === "answer") {
      const save = await client.rpc("save_mcq_answer", {
        ...attempt, p_question_id: input.questionId, p_option_id: input.optionId, p_position: input.position,
      });
      if (save.error) return Response.json({ code: "ANSWER_NOT_SAVED" }, { status: 409, headers });
      return new Response(null, { status: 204, headers });
    }
    const result = await client.rpc("submit_mcq_attempt", {
      ...attempt, p_acknowledged_unanswered: input.acknowledgeUnanswered,
    });
    if (result.error) return Response.json({ code: "ATTEMPT_NOT_SUBMITTED" }, { status: 409, headers });
    return Response.json({ points: result.data, total: 10 }, { headers });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof TypeError) {
      return Response.json({ code: "INVALID_MCQ_REQUEST" }, { status: 400, headers });
    }
    if (error instanceof RangeError) return Response.json({ code: "BODY_TOO_LARGE" }, { status: 413, headers });
    return Response.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503, headers });
  }
}
