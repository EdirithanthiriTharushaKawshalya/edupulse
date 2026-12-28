import type { ApiStatus, StudentOverview } from "@edupulse/types";
import { apiOriginSchema, apiStatusSchema, studentOverviewSchema, studentDashboardSchema, studentSessionSchema,
  studentVideoLibrary, studentWorkspaceResponses, type StudentWorkspaceCommand, submissionIntentSchema, validatePdfEnvelope } from "@edupulse/validation";

export function createApiClient(
  origin: string,
  { allowHttpLoopback = false, fetcher = fetch }: {
    allowHttpLoopback?: boolean;
    fetcher?: typeof fetch;
  } = {},
) {
  const base = apiOriginSchema(allowHttpLoopback).parse(origin);
  return {
    async signInStudent(input: { email: string; password: string }) {
      const response = await fetcher(new URL("/api/v1/student/session", base), {
        method: "POST", cache: "no-store", credentials: "omit", redirect: "error",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        const failure = studentSessionSchema.error.safeParse(await response.json());
        throw new Error(failure.success ? failure.data.code : "SIGN_IN_FAILED");
      }
      return studentSessionSchema.success.parse(await response.json()).accessToken;
    },
    async studentDashboard(token: string) {
      const response = await fetcher(new URL("/api/v1/student/dashboard", base), {
        cache: "no-store", credentials: "omit", redirect: "error",
        headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(response.status === 401 ? "SESSION_EXPIRED" : "DASHBOARD_UNAVAILABLE");
      return studentDashboardSchema.parse(await response.json());
    },
    async studentVideos(token: string, query: string, page: number) {
      const url = new URL("/api/v1/student/videos", base);
      url.search = new URLSearchParams({ q: query, page: String(page) }).toString();
      const response = await fetcher(url, {
        cache: "no-store", credentials: "omit", redirect: "error",
        headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(response.status === 401 ? "SESSION_EXPIRED" : "VIDEOS_UNAVAILABLE");
      return studentVideoLibrary.parse(await response.json());
    },
    async studentWorkspace<Action extends keyof typeof studentWorkspaceResponses>(
      token: string,
      command: Extract<StudentWorkspaceCommand, { action: Action }> & { action: Action },
      signal?: AbortSignal,
    ): Promise<ReturnType<(typeof studentWorkspaceResponses)[Action]["parse"]>> {
      const response = await fetcher(new URL("/api/v1/student/workspace", base), {
        method: "POST", cache: "no-store", credentials: "omit", redirect: "error",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(command),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(response.status === 401 ? "SESSION_EXPIRED" : "WORKSPACE_UNAVAILABLE");
      const schema = studentWorkspaceResponses[command.action];
      return schema.parse(response.status === 204 ? undefined : await response.json()) as ReturnType<(typeof studentWorkspaceResponses)[Action]["parse"]>;
    },
    async endStudentSession(token: string) {
      const response = await fetcher(new URL("/api/v1/student/session", base), {
        method: "DELETE", cache: "no-store", credentials: "omit", redirect: "error",
        headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000),
      });
      if (!response.ok && response.status !== 401) throw new Error("REVOKE_FAILED");
    },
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
      if (!response.ok) {
        if (response.status === 401) throw new Error("SESSION_EXPIRED");
        if (response.status === 409) {
          const failure: unknown = await response.json().catch(() => null);
          if (typeof failure === "object" && failure && "code" in failure && failure.code === "SUBMISSION_FINALIZED") {
            throw new Error("SUBMISSION_FINALIZED");
          }
        }
        throw new Error("The PDF upload could not be authorized.");
      }
      return uploadQuarantinedPdf(await response.json(), file, signal, fetcher);
    },
  };
}

export async function uploadQuarantinedPdf(value: unknown, file: Blob, signal?: AbortSignal, fetcher = fetch) {
  const intent = submissionIntentSchema.parse(value);
  const form = new FormData();
  form.append("cacheControl", "0");
  form.append("", new Blob([file], { type: "application/pdf" }), "submission.pdf");
  const uploaded = await fetcher(intent.uploadUrl, {
    method: "PUT", credentials: "omit", redirect: "error", signal, body: form,
    headers: { "x-upsert": "false" },
  });
  if (!uploaded.ok) throw new Error("The PDF upload did not reach quarantine.");
  return { assetId: intent.assetId, state: intent.state };
}
