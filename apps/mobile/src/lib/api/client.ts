import { createApiClient } from "@edupulse/api-client";

export function getApiClient() {
  const origin = process.env.NEXT_PUBLIC_API_BASE_URL;
  return origin ? createApiClient(origin, {
    allowHttpLoopback: process.env.NODE_ENV === "development",
  }) : null;
}
