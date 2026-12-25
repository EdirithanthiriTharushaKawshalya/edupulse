import type { ApiStatus } from "@edupulse/types";
import { apiResponseHeaders } from "@/lib/api/cors";

export const dynamic = "force-dynamic";

const status: ApiStatus = { service: "edupulse", apiVersion: 1 };

export function GET(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, {
    status: 403, headers: { Vary: "Origin", "Cache-Control": "no-store" },
  });
  return Response.json(status, { headers });
}
