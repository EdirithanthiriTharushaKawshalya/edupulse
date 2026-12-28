import { EmptyState } from "@edupulse/ui";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { AnnouncementComposer } from "@/components/communication-forms";
import { SentAnnouncementList } from "@/components/sent-announcement-list";
import { teacherAnnouncementWorkspace } from "@/features/communications/schemas";

const notifications = z.array(z.object({
  id: z.uuid(), code: z.string(), createdAt: z.iso.datetime({ offset: true }), readAt: z.iso.datetime({ offset: true }).nullable(),
  title: z.string().nullish(), body: z.string().nullish(),
  startsAt: z.iso.datetime({ offset: true }).nullish(), endsAt: z.iso.datetime({ offset: true }).nullish(),
}));

const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

const labels: Record<string, string> = {
  BACKUP_FAILED: "A backup failure was recorded",
  RESTORE_TEST_FAILED: "A restore test failure was recorded",
  PAPER_RELEASED: "A new lesson paper is available",
  SCRIPT_ASSIGNED: "An anonymous answer script was assigned to you",
  MARKED_PDF_REJECTED: "A marked PDF needs to be replaced",
  MARKING_COMPLETED: "A marker submitted a paper for review",
  RESULT_RELEASED: "Your paper result has been released",
  DIRECT_MESSAGE: "New private message",
  ZOOM_RECORDING_AVAILABLE: "A Zoom recording is available",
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
  const admin = createAdminSupabase();
  const scope = { p_user_id: actor.id, p_session_id: actor.sessionId };
  const [response, outgoing] = await Promise.all([
    admin.rpc("web_notifications", scope),
    actor.role === "teacher" ? admin.rpc("teacher_announcement_workspace", scope) : null,
  ]);
  const result = notifications.safeParse(response.data);
  const announcements = teacherAnnouncementWorkspace.safeParse(outgoing?.data);
  return <section>
      <WorkspaceHeading>Notifications</WorkspaceHeading>
    {actor.role === "teacher" && <div className="mb-6 grid gap-3">
      {announcements.success ? <>
        <details className="rounded-2xl border border-border bg-card p-4">
          <summary className="cursor-pointer font-semibold text-primary">Notify a whole batch</summary>
          <div className="mt-4 max-w-lg">
            {announcements.data.batches.length ? <AnnouncementComposer id={randomUUID()} batches={announcements.data.batches} />
              : <EmptyState>No teaching batches are assigned to you.</EmptyState>}
          </div>
        </details>
        <details className="rounded-2xl border border-border bg-card p-4">
          <summary className="cursor-pointer font-semibold text-primary">Sent announcements</summary>
          <SentAnnouncementList items={announcements.data.sent} />
        </details>
      </> : <p role="alert">Teacher announcements are unavailable.</p>}
    </div>}
    {actor.role === "teacher" && <h2 className="mb-3 text-xl font-semibold">Inbox</h2>}
    {response.error || !result.success ? <p role="alert">Notifications are unavailable.</p> : (
      result.data.length === 0 ? <EmptyState>You have no notifications.</EmptyState> :
      <ul className="grid gap-3">{result.data.map((notice) => <li key={notice.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="font-medium">{notice.title ?? labels[notice.code] ?? notice.code.replaceAll("_", " ")}</p>
        <time dateTime={notice.createdAt} className="text-sm text-muted-foreground">
          {date.format(new Date(notice.createdAt))}
        </time>
        {notice.startsAt && notice.endsAt && <p className="mt-2 text-sm font-medium">{date.format(new Date(notice.startsAt))} to {date.format(new Date(notice.endsAt))}</p>}
        {notice.body && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{notice.body}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2 empty:hidden">
        {notice.code === "DIRECT_MESSAGE" && <Link href="/messages" className="web-action">Open Messages</Link>}
        {["PAPER_RELEASED", "SCRIPT_ASSIGNED", "MARKING_COMPLETED", "MARKED_PDF_REJECTED", "RESULT_RELEASED"].includes(notice.code) &&
          <Link href="/papers" className="web-action">Open Papers</Link>}
        {!notice.readAt && <form action={markSeen}>
          <input type="hidden" name="notification" value={notice.id} />
          <button className="web-action">Mark as read</button>
        </form>}
        </div>
      </li>)}</ul>
    )}
  </section>;
}
