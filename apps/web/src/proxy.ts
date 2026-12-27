import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseBrowserEnv } from "./lib/supabase/config";

export async function proxy(request: NextRequest) {
  if (!request.cookies.getAll().some(({ name }) => /^sb-.*-auth-token(?:\.\d+)?$/.test(name))) {
    return NextResponse.next();
  }
  let response = NextResponse.next({ request });
  try {
    const { url, publishableKey } = getSupabaseBrowserEnv();
    const auth = createServerClient(url, publishableKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (values) => {
          for (const { name, value } of values) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of values) {
            response.cookies.set(name, value, { ...options, secure: true, httpOnly: true, sameSite: "lax" });
          }
        },
      },
    });
    await auth.auth.getClaims();
  } catch {
    // Pages and actions still verify the application session before accessing data.
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/", "/dashboard/:path*", "/teaching/:path*", "/papers/:path*", "/zoom", "/payments", "/marker-payments", "/batch-deletions", "/administration/:path*", "/videos", "/recordings", "/notifications", "/messages", "/sessions", "/first-login", "/reset-password", "/verify-email"],
};
