import { getMobileOrigins } from "../env/server";

export function apiResponseHeaders(request: Request) {
  const origin = request.headers.get("origin");
  const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
  if (origin && origin !== new URL(request.url).origin && !getMobileOrigins().includes(origin)) return null;
  if (origin) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}
