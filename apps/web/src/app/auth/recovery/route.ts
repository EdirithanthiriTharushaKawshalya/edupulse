import { redirect } from "next/navigation";
import { apiOriginSchema } from "@edupulse/validation";
import { createRequestSupabase } from "@/lib/supabase/server";
import { getWebIdentity, setPasswordFlow } from "@/lib/auth/web-session";

export async function GET(request: Request) {
  let accepted = false;
  try {
    const callback = new URL(request.url);
    const origin = apiOriginSchema(process.env.NODE_ENV === "development").parse(process.env.EDUPULSE_APP_URL);
    const code = callback.searchParams.get("code");
    if (callback.origin === origin && code && code.length <= 256) {
      const auth = await createRequestSupabase();
      const flowId = callback.searchParams.get("sb_flow_id") ?? undefined;
      const exchange = await auth.auth.exchangeCodeForSession(code, { flowId });
      if (!exchange.error && "redirectType" in exchange.data && exchange.data.redirectType === "recovery") {
        const user = await getWebIdentity(true);
        if (user && user.id === exchange.data.user.id) {
          await setPasswordFlow(user.sessionId, "recovery");
          accepted = true;
        }
      }
    }
  } catch {
    // The callback exposes neither the provider error nor the one-time code.
  }
  redirect(accepted ? "/reset-password" : "/forgot-password");
}
