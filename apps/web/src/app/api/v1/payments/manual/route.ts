import { ZodError } from "zod";
import { readBoundedJson } from "@/lib/api/request";
import { resolveBearerActor } from "@/lib/auth/bearer";
import { apiResponseHeaders } from "@/lib/api/cors";
import { confirmManualPayment } from "@/features/payments/server/confirm-manual-payment";
import { supabaseManualPaymentStore } from "@/features/payments/server/supabase-store";

export function OPTIONS(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403, headers: { Vary: "Origin", "Cache-Control": "no-store" } });
  headers.set("Access-Control-Allow-Methods", "POST");
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  return new Response(null, { status: 204, headers });
}

export async function POST(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403, headers: { Vary: "Origin", "Cache-Control": "no-store" } });

  let actor;
  try {
    actor = await resolveBearerActor(request);
  } catch {
    return Response.json({ code: "AUTH_UNAVAILABLE" }, { status: 503, headers });
  }
  if (!actor) return Response.json({ code: "UNAUTHENTICATED" }, { status: 401, headers });
  if (actor.role !== "teacher") return Response.json({ code: "FORBIDDEN" }, { status: 403, headers });

  let input: unknown;
  try {
    input = await readBoundedJson(request);
  } catch (error) {
    const tooLarge = error instanceof RangeError;
    return Response.json({ code: tooLarge ? "BODY_TOO_LARGE" : "INVALID_PAYMENT" },
      { status: tooLarge ? 413 : 400, headers });
  }

  try {
    return Response.json(await confirmManualPayment(actor, input, supabaseManualPaymentStore), { headers });
  } catch (error) {
    const validationError = error instanceof ZodError;
    return Response.json({ code: validationError ? "INVALID_PAYMENT" : "PAYMENT_NOT_CONFIRMED" },
      { status: validationError ? 400 : 409, headers });
  }
}
