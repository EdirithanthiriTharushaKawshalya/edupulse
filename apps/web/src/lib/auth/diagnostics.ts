import "server-only";

export function logAuthFailure(stage: string, error?: unknown) {
  const details = error && typeof error === "object" ? error : {};
  const code = "code" in details ? details.code : undefined;
  const status = "status" in details ? details.status : undefined;
  const knownCode = typeof code === "string" && /^(?:[0-9A-Z]{5}|PGRST\d{3}|CONFIG_[A-Z_]+|invalid_credentials|email_not_confirmed|over_request_rate_limit|unexpected_failure|hook_[a-z_]+)$/.test(code);
  const safeStatus = typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599;
  // Emit fields only. Provider messages, request data, identity and tokens can contain secrets.
  console.warn(`[EduPulse auth] ${JSON.stringify({ stage, code: knownCode ? code : undefined, status: safeStatus ? status : undefined })}`);
}
