import { z } from "zod";
import { apiOriginSchema } from "@edupulse/validation";

export const supabasePublicSchema = z.object({
  url: apiOriginSchema(),
  publishableKey: z.string().trim().min(1),
});

export function getSupabaseBrowserEnv() {
  const config = supabasePublicSchema.safeParse({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  if (!config.success) throw new Error("Hosted Supabase is not configured.");
  return config.data;
}
