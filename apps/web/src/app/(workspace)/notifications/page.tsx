import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";

const notifications = z.array(z.object({
  id: z.uuid(), code: z.string(), createdAt: z.iso.datetime({ offset: true }), readAt: z.iso.datetime({ offset: true }).nullable(),
}));

const labels: Record<string, string> = {
  ZOOM_CLASS_CHANGED: "A Zoom class was updated",
  ZOOM_CLASS_CANCELLED: "A Zoom class was cancelled",
  ZOOM_REMINDER_1H: "Your Zoom class starts in one hour",
  ZOOM_REMINDER_24H: "Your Zoom class starts within 24 hours",
};

async function markSeen(form: FormData) {
  "use server";
  const actor = await getWebActor();
  if (!actor) redirect("/login");
  const id = z.uuid().parse(form.get("notification"));
  const response = await createAdminSupabase().rpc("mark_web_notification_seen", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_notification_id: id,
  });
  if (response.error || !response.data) throw new Error("The notification could not be updated.");
  revalidatePath("/notifications");
}

export default async function Notifications() {
  const actor = await requireWorkspaceActor();
  const response = await createAdminSupabase().rpc("web_notifications", { p_user_id: actor.id, p_session_id: actor.sessionId });
  const result = notifications.safeParse(response.data);
  return <section>
      <WorkspaceHeading>Notifications</WorkspaceHeading>
    {response.error || !result.success ? <p role="alert">Notifications are unavailable.</p> : (
      result.data.length === 0 ? <p>You have no notifications.</p> :
      <ul className="grid gap-3">{result.data.map((notice) => <li key={notice.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="font-medium">{labels[notice.code] ?? notice.code.replaceAll("_", " ")}</p>
        <time dateTime={notice.createdAt} className="text-sm text-muted-foreground">
          {new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" }).format(new Date(notice.createdAt))}
        </time>
        {!notice.readAt && <form action={markSeen}>
          <input type="hidden" name="notification" value={notice.id} />
          <button className="min-h-11 text-sm font-medium text-primary">Mark as read</button>
        </form>}
      </li>)}</ul>
    )}
  </section>;
}
