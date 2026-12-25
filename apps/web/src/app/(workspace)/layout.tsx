import type { ReactNode } from "react";
import { z } from "zod";
import { Workspace } from "@/components/workspace";
import { SessionActivity } from "@/components/auth/session-activity";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const sessions = z.array(z.object({
  current: z.boolean(),
  lastActivity: z.iso.datetime({ offset: true }),
}));

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const actor = await requireWorkspaceActor();
  const response = await createAdminSupabase().rpc("list_web_sessions", {
    p_user_id: actor.id, p_session_id: actor.sessionId,
  });
  const parsed = sessions.safeParse(response.data);
  const activity = parsed.success ? parsed.data.find((item) => item.current)?.lastActivity : undefined;
  const expiry = activity ? Date.parse(activity) + (actor.role === "student" ? 60 : 30) * 60000 : 0;

  return (
    <Workspace role={actor.role}>
      <SessionActivity initialExpiry={expiry} />
      {children}
    </Workspace>
  );
}
