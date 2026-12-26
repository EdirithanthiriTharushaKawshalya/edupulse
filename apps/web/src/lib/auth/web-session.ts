import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { createAdminSupabase, createRequestSupabase } from "../supabase/server";

export const appRole = z.enum(["student", "teacher", "marker", "technical_admin"]);
const identity = z.object({ sub: z.uuid(), session_id: z.uuid() });

export async function getWebIdentity(writable = false) {
  const jar = await cookies();
  if (!jar.getAll().some(({ name }) => /^sb-.*-auth-token(?:\.\d+)?$/.test(name))) return null;
  const auth = await createRequestSupabase(writable);
  const response = await auth.auth.getClaims();
  const parsed = identity.safeParse(response.data?.claims);
  if (response.error || !parsed.success) return null;
  return { id: parsed.data.sub, sessionId: parsed.data.session_id };
}

export async function getWebActor() {
  const user = await getWebIdentity();
  if (!user) return null;
  const result = await createAdminSupabase().rpc("resolve_application_session", {
    p_user_id: user.id, p_session_id: user.sessionId,
  });
  if (result.error) throw new Error("Application session lookup failed.");
  const role = appRole.safeParse(result.data);
  return role.success ? { ...user, role: role.data } : null;
}

export function authDigest(scope: string, value: string) {
  const key = process.env.EDUPULSE_AUTH_SECRET;
  if (!key || key.length < 32) {
    throw Object.assign(new Error("The application authentication secret is not configured."), { code: "CONFIG_AUTH_SECRET_INVALID" });
  }
  return createHmac("sha256", key).update(scope).update("\0").update(value).digest("hex");
}

const flowCookie = "edupulse-auth-flow";

export async function setPasswordFlow(sessionId: string, purpose: "initial" | "recovery") {
  const expires = Date.now() + 10 * 60 * 1000;
  const value = `${purpose}.${sessionId}.${expires}`;
  (await cookies()).set(flowCookie, `${value}.${authDigest("password-flow", value)}`, {
    secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 600,
  });
}

export async function hasPasswordFlow(sessionId: string, purpose: "initial" | "recovery") {
  const token = (await cookies()).get(flowCookie)?.value;
  if (!token) return false;
  const [mode, session, expires, digest, extra] = token.split(".");
  if (extra !== undefined || mode !== purpose || session !== sessionId
    || !/^\d{13}$/.test(expires ?? "") || Number(expires) <= Date.now()
    || !/^[a-f0-9]{64}$/.test(digest ?? "")) return false;
  return timingSafeEqual(Buffer.from(digest, "hex"),
    Buffer.from(authDigest("password-flow", [mode, session, expires].join(".")), "hex"));
}

export async function clearPasswordFlow() {
  (await cookies()).delete(flowCookie);
}
