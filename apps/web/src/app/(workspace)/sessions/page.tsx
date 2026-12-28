import { EmptyState } from "@edupulse/ui";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { z } from "zod";
import { revokeDeviceAction } from "@/lib/auth/actions";
import { createAdminSupabase } from "@/lib/supabase/server";

const sessions = z.array(z.object({ id: z.uuid(), lastActivity: z.iso.datetime({ offset: true }), current: z.boolean() }));
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

export default async function Sessions() {
  const actor = await requireWorkspaceActor();
  const response = await createAdminSupabase().rpc("list_web_sessions", { p_user_id: actor.id, p_session_id: actor.sessionId });
  const result = sessions.safeParse(response.data);
  return (
    <section>
      <WorkspaceHeading>Active sessions</WorkspaceHeading>
      {response.error || !result.success ? <p role="alert">The session list is unavailable.</p> : (
        result.data.length ? <ul className="grid gap-3">{result.data.map((session) => (
          <li key={session.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="font-medium">{session.current ? "Current session" : "Other session"}</p>
            <p className="text-sm text-muted-foreground">Last activity {date.format(new Date(session.lastActivity))}</p>
            {!session.current && <form action={revokeDeviceAction} className="mt-2">
              <input type="hidden" name="device" value={session.id} />
              <button className="web-action" data-tone="danger">End this session</button>
            </form>}
          </li>
        ))}</ul> : <EmptyState>No active sessions.</EmptyState>
      )}
    </section>
  );
}
