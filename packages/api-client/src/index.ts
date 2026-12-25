import type { ApiStatus, StudentOverview } from "@edupulse/types";
import { apiOriginSchema, apiStatusSchema, studentOverviewSchema, submissionIntentSchema, validatePdfEnvelope } from "@edupulse/validation";

export function createApiClient(
  origin: string,
  { allowHttpLoopback = false, fetcher = fetch }: {
    allowHttpLoopback?: boolean;
    fetcher?: typeof fetch;
  } = {},
) {
  const base = apiOriginSchema(allowHttpLoopback).parse(origin);
  return {
    async status(signal?: AbortSignal): Promise<ApiStatus> {
      const response = await fetcher(new URL("/api/v1/status", base), {
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        signal,
      });
      if (!response.ok) {
        throw new Error("EduPulse API is unavailable");
      }
      return apiStatusSchema.parse(await response.json());
    },
    async studentOverview(batchId: string, token: string, signal?: AbortSignal): Promise<StudentOverview> {
      const url = new URL("/api/v1/student/overview", base);
      url.searchParams.set("batch", batchId);
      const response = await fetcher(url, {
        cache: "no-store", credentials: "omit", redirect: "error", signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Student overview is unavailable");
      return studentOverviewSchema.parse(await response.json());
    },
    async uploadSubmission(
      assignmentId: string,
      file: Blob,
      token: string,
      signal?: AbortSignal,
    ) {
      const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      validatePdfEnvelope(header, file.size);
      const intentUrl = new URL("/api/v1/student/submission-intents", base);
      intentUrl.searchParams.set("assignment", assignmentId);
      const response = await fetcher(intentUrl, {
        method: "POST", cache: "no-store", credentials: "omit", redirect: "error", signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("The PDF upload could not be authorized.");
      const intent = submissionIntentSchema.parse(await response.json());
      const form = new FormData();
      form.append("cacheControl", "0");
      form.append("", new Blob([file], { type: "application/pdf" }), "submission.pdf");
      const uploaded = await fetcher(intent.uploadUrl, {
        method: "PUT", credentials: "omit", redirect: "error", signal, body: form,
        headers: { "x-upsert": "false" },
      });
      if (!uploaded.ok) throw new Error("The PDF upload did not reach quarantine.");
      return { assetId: intent.assetId, state: intent.state };
    },
  };
}
