import "server-only";

export function logAuthFailure(stage: string, error?: unknown) {
  if (process.env.NODE_ENV !== "development") return;
  const details = error && typeof error === "object" ? error : {};
  const code = "code" in details ? details.code : undefined;
  const status = "status" in details ? details.status : undefined;
  console.warn("[EduPulse auth]", stage, {
    code: typeof code === "string" && /^[A-Z0-9_]{1,48}$/i.test(code) ? code : undefined,
    status: typeof status === "number" ? status : undefined,
  });
}
