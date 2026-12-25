import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getSupabaseBrowserEnv } from "../supabase/config";
import { createAdminSupabase } from "../supabase/server";
import { logAuthFailure } from "./diagnostics";

export function isSyntheticEmail(email: string) {
  return email.toLowerCase().endsWith("@edu-demo.example");
}

export async function approvedSyntheticTarget(email: string) {
  const ref = process.env.EDUPULSE_DEV_AUTH_PROJECT_REF;
  if (!isSyntheticEmail(email) || process.env.NODE_ENV !== "development") return null;
  if (process.env.EDUPULSE_DEV_AUTH !== "true" || !ref || !/^[a-z]{20}$/.test(ref)) {
    logAuthFailure("synthetic-login-environment");
    return null;
  }
  if (getSupabaseBrowserEnv().url !== `https://${ref}.supabase.co`) {
    logAuthFailure("synthetic-login-project-mismatch");
    return null;
  }
  const checked = await createAdminSupabase().rpc("is_development_seed_target", { p_project_ref: ref });
  if (checked.error || checked.data !== true) {
    logAuthFailure("synthetic-login-project-marker", checked.error);
    return null;
  }
  return ref;
}

export function isOwnedSyntheticIdentity(user: { email?: string; app_metadata: Record<string, unknown> }, ref: string) {
  return Boolean(user.email && isSyntheticEmail(user.email) &&
    user.app_metadata.edupulse_seed === "edupulse-dev-v1" && user.app_metadata.edupulse_project === ref);
}

export async function captureSyntheticCode(ref: string, userId: string, email: string, code: string) {
  const approved = await approvedSyntheticTarget(email);
  if (approved !== ref || !/^[a-f0-9-]{36}$/i.test(userId)) throw new Error("Synthetic code capture is unavailable.");
  const directory = resolve(process.cwd(), "../../.local-tools/edupulse-seed/otp", ref);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(resolve(directory, `${userId}.json`), JSON.stringify({
    email, code, expiresAt: new Date(Date.now() + 600000).toISOString(),
  }, null, 2), { mode: 0o600 });
}
