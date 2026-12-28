import { apiOriginSchema } from "@edupulse/validation";
import { createApiClient } from "@edupulse/api-client";

export function getApiClient() {
  const origin = process.env.NEXT_PUBLIC_API_BASE_URL;
  return origin ? createApiClient(origin, {
    allowHttpLoopback: process.env.NODE_ENV === "development",
  }) : null;
}

export function getWebsiteLink(path: "/login" | "/forgot-password") {
  const origin = apiOriginSchema(process.env.NODE_ENV === "development").safeParse(process.env.NEXT_PUBLIC_API_BASE_URL);
  return origin.success ? new URL(path, origin.data).href : null;
}
