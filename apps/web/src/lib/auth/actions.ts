"use server";

import { randomInt } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { apiOriginSchema } from "@edupulse/validation";
import { approvedSyntheticTarget, captureSyntheticCode, isOwnedSyntheticIdentity, isSyntheticEmail } from "./dev-auth";
import { sendTransactionalEmail } from "../email/resend";
import { logAuthFailure } from "./diagnostics";
import { createRequestSupabase, createAdminSupabase } from "../supabase/server";
import { appRole, authDigest, clearPasswordFlow, getWebActor, getWebIdentity, hasPasswordFlow, setPasswordFlow } from "./web-session";

type State = { message: string; success?: boolean; devices?: { id: string; lastActivity: string }[] };
const devicesSchema = z.array(z.object({ id: z.uuid(), lastActivity: z.iso.datetime({ offset: true }) }));

async function replacementState(userId: string): Promise<State> {
  const result = await createAdminSupabase().rpc("web_replacement_devices", { p_user_id: userId });
  const devices = devicesSchema.safeParse(result.data);
  return !result.error && devices.success
    ? { message: "Two devices are active. Choose one to end, then submit your credentials again.", devices: devices.data }
    : { message: "Two devices are already active. Sign out on one and try again." };
}

function replacementId(form: FormData) {
  const value = z.uuid().safeParse(form.get("replaceSession"));
  return value.success ? value.data : undefined;
}
const email = z.email().max(254);
const credentials = z.object({ email, password: z.string().min(1).max(128) });
const accountState = z.object({ role: appRole, setupRequired: z.boolean(), temporaryValid: z.boolean() });
const newPassword = z.string().min(8).max(72).regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/).regex(/[^A-Za-z0-9]/);
const unavailable = "Authentication is unavailable. Contact your EduPulse administrator.";

export async function loginAction(_state: State, form: FormData): Promise<State> {
  const input = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!input.success) return { message: "Enter your account email and password." };

  let destination: string | undefined;
  let stage = "login-policy";
  try {
    const synthetic = isSyntheticEmail(input.data.email);
    if (synthetic && process.env.NODE_ENV !== "development") {
      logAuthFailure("synthetic-login-outside-development");
      return { message: "Demo accounts are available in local development. Use an account provisioned for this deployment." };
    }
    const devRef = synthetic ? await approvedSyntheticTarget(input.data.email) : null;
    if (synthetic && !devRef) return { message: unavailable };
    if (!synthetic && process.env.EDUPULSE_PASSWORD_HOOK_VERIFIED !== "true") {
      logAuthFailure("password-hook-unverified", { code: "CONFIG_PASSWORD_HOOK_UNVERIFIED" });
      return { message: unavailable };
    }
    stage = "initialize-supabase";
    const admin = createAdminSupabase();
    const auth = await createRequestSupabase();
    stage = "sign-in-with-password";
    const login = await auth.auth.signInWithPassword(input.data);
    if (login.error || !login.data.session) {
      logAuthFailure(stage, login.error);
      return { message: "Sign-in failed. Check your details or contact your administrator." };
    }
    if (devRef && !isOwnedSyntheticIdentity(login.data.user, devRef)) {
      logAuthFailure("synthetic-login-ownership");
      await auth.auth.signOut({ scope: "local" });
      return { message: unavailable };
    }
    stage = "read-verified-identity";
    const user = await getWebIdentity(true);
    if (!user || user.id !== login.data.user.id) {
      logAuthFailure(stage);
      return { message: unavailable };
    }
    const scope = { p_user_id: user.id, p_session_id: user.sessionId };
    stage = "web-account-state";
    const account = await admin.rpc("web_account_state", { p_user_id: user.id });
    if (account.error) {
      logAuthFailure(stage, account.error);
      return { message: unavailable };
    }
    const state = accountState.safeParse(account.data);
    if (!state.success || (state.data.setupRequired && !state.data.temporaryValid)) {
      logAuthFailure("account-not-activated");
      await auth.auth.signOut({ scope: "local" });
      return { message: "Contact your administrator to activate this account." };
    }

    if (state.data.setupRequired) {
      stage = "initial-password-flow";
      await setPasswordFlow(user.sessionId, "initial");
      destination = "/first-login";
    } else if (state.data.role === "student") {
      stage = "admit-student-session";
      const admission = await admin.rpc("admit_student_session", { ...scope, p_replace_session_id: replacementId(form) });
      if (admission.error || admission.data !== "ADMITTED") {
        if (admission.data !== "DEVICE_LIMIT") logAuthFailure(stage, admission.error);
        await auth.auth.signOut({ scope: "local" });
        return admission.data === "DEVICE_LIMIT" ? await replacementState(user.id) : { message: unavailable };
      }
      destination = "/dashboard/student";
    } else {
      if (devRef && process.env.EDUPULSE_DEV_PASSWORD_ONLY_STAFF === "true") {
        stage = "admit-development-staff-session";
        const admission = await admin.rpc("admit_development_staff_session", {
          ...scope, p_project_ref: devRef, p_replace_session_id: replacementId(form),
        });
        if (admission.error?.code !== "PGRST202") {
          if (admission.error || admission.data !== "ADMITTED") {
            if (admission.data !== "DEVICE_LIMIT") logAuthFailure(stage, admission.error);
            await auth.auth.signOut({ scope: "local" });
            return admission.data === "DEVICE_LIMIT" ? await replacementState(user.id) : { message: unavailable };
          }
          destination = `/dashboard/${state.data.role}`;
        } else {
          logAuthFailure("development-staff-migration-missing", admission.error);
        }
      }
      if (!destination) {
        stage = "issue-privileged-login-code";
        const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
        const digest = authDigest("privileged-email-otp", `${user.sessionId}:${code}`);
        const issued = await admin.rpc("issue_privileged_login_code", { ...scope, p_digest: digest });
        if (issued.error || !issued.data || !login.data.user.email) {
          logAuthFailure(stage, issued.error);
          await auth.auth.signOut({ scope: "local" });
          return { message: "A verification code could not be issued. Wait a minute and try signing in again." };
        }
        stage = "deliver-privileged-login-code";
        if (devRef) await captureSyntheticCode(devRef, user.id, login.data.user.email, code);
        else {
          try {
            await sendTransactionalEmail({
              to: login.data.user.email, subject: "Your EduPulse sign-in code",
              text: `Your EduPulse sign-in code is ${code}. It expires in 10 minutes. If you did not attempt to sign in, you can ignore this email.`,
              idempotencyKey: `edupulse-otp/${user.sessionId}`,
            });
          } catch (error) {
            logAuthFailure(stage, error);
            await auth.auth.signOut({ scope: "local" });
            return { message: "The verification email could not be sent. Contact your EduPulse administrator." };
          }
        }
        destination = "/verify-email";
      }
    }
  } catch (error) {
    logAuthFailure(stage, error);
    return { message: unavailable };
  }
  if (destination) redirect(destination);
  return { message: unavailable };
}

export async function verifyEmailAction(_state: State, form: FormData): Promise<State> {
  const code = z.string().regex(/^\d{6}$/).safeParse(form.get("code"));
  if (!code.success) return { message: "Enter the six-digit code from your email." };
  try {
    const user = await getWebIdentity(true);
    if (!user) return { message: "Your sign-in expired. Start again from the login page." };
    const response = await createAdminSupabase().rpc("verify_privileged_login_code", {
      p_user_id: user.id, p_session_id: user.sessionId,
      p_digest: authDigest("privileged-email-otp", `${user.sessionId}:${code.data}`),
      p_replace_session_id: replacementId(form),
    });
    if (response.error) {
      logAuthFailure("verify-privileged-login-code", response.error);
      return { message: unavailable };
    }
    if (response.data === "DEVICE_LIMIT") return replacementState(user.id);
    if (response.data !== "ADMITTED") return { message: "That code is invalid or has expired." };
  } catch (error) {
    logAuthFailure("verify-privileged-session", error);
    return { message: unavailable };
  }
  redirect("/");
}

export async function requestResetAction(_state: State, form: FormData): Promise<State> {
  const address = email.safeParse(form.get("email"));
  if (!address.success) return { message: "Enter the email address for your account." };
  if (isSyntheticEmail(address.data)) return { message: "Use the local development credential file for synthetic accounts." };
  try {
    const origin = apiOriginSchema(process.env.NODE_ENV === "development").parse(process.env.EDUPULSE_APP_URL);
    const auth = await createRequestSupabase();
    const recovery = await auth.auth.resetPasswordForEmail(address.data, {
      redirectTo: new URL("/auth/recovery", origin).href,
    });
    if (recovery.error) logAuthFailure("request-password-recovery", recovery.error);
  } catch (error) {
    logAuthFailure("initialize-password-recovery", error);
    return { message: "Password recovery is unavailable. Contact your administrator." };
  }
  return { success: true, message: "If recovery is available for that account, follow the link sent to your email." };
}

async function changePassword(form: FormData, purpose: "initial" | "recovery"): Promise<State> {
  const password = newPassword.safeParse(form.get("password"));
  if (!password.success || password.data !== form.get("confirmPassword")) {
    return { message: "Use matching passwords with at least eight characters, including uppercase, lowercase, a number and a symbol." };
  }
  try {
    const user = await getWebIdentity(true);
    if (!user || !await hasPasswordFlow(user.sessionId, purpose)) {
      return { message: "This password-change session expired. Start again." };
    }
    const admin = createAdminSupabase();
    const auth = await createRequestSupabase();
    const changed = await auth.auth.updateUser({ password: password.data });
    if (changed.error) return { message: "The password could not be changed. Check the password requirements." };
    if (purpose === "initial") {
      const completion = await admin.rpc("record_initial_password_change", { p_user_id: user.id });
      if (completion.error || !completion.data) return { message: "Contact your administrator to complete account activation." };
    }
    const revoked = await admin.rpc("revoke_web_session", { p_user_id: user.id, p_session_id: user.sessionId, p_all: true });
    await auth.auth.signOut({ scope: "global" });
    await clearPasswordFlow();
    if (revoked.error) return { message: "The password changed. Contact your administrator to verify session revocation." };
  } catch {
    return { message: unavailable };
  }
  redirect("/login?updated=1");
}

export async function initialPasswordAction(_state: State, form: FormData) {
  return changePassword(form, "initial");
}

export async function resetPasswordAction(_state: State, form: FormData) {
  return changePassword(form, "recovery");
}

export async function logoutAction() {
  const auth = await createRequestSupabase();
  const user = await getWebIdentity(true);
  if (user) {
    const result = await createAdminSupabase().rpc("revoke_web_session", { p_user_id: user.id, p_session_id: user.sessionId });
    if (result.error) throw new Error("Sign-out could not revoke the session. Try again.");
  }
  await auth.auth.signOut({ scope: "local" });
  await clearPasswordFlow();
  redirect("/login");
}

export async function revokeDeviceAction(form: FormData) {
  const id = z.uuid().parse(form.get("device"));
  const actor = await getWebActor();
  if (!actor || id === actor.sessionId) redirect("/login");
  const result = await createAdminSupabase().rpc("revoke_web_session", { p_user_id: actor.id, p_session_id: id });
  if (result.error) throw new Error("Could not end the device session.");
  redirect("/sessions");
}

export async function refreshActivityAction(): Promise<number | null> {
  try {
    const actor = await getWebActor();
    if (!actor) return null;
    const result = await createAdminSupabase().rpc("touch_application_session", {
      p_user_id: actor.id, p_session_id: actor.sessionId,
    });
    if (result.error || !result.data) return null;
    return Date.now() + (actor.role === "student" ? 60 : 30) * 60 * 1000;
  } catch {
    return null;
  }
}
