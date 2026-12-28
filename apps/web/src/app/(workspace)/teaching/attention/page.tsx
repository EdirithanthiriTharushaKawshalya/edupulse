import { EmptyState } from "@edupulse/ui";
import { redirect } from "next/navigation";
import { z } from "zod";
import { WorkspaceHeading } from "@/components/workspace";
import { ReviewAttendanceAlertForm } from "@/components/attendance-forms";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const alerts = z.array(z.object({
  id: z.uuid(), batch: z.string(), email: z.string().nullable(), created_at: z.iso.datetime({ offset: true }),
  reviewed_at: z.iso.datetime({ offset: true }).nullable(), follow_up: z.string().nullable(),
}));
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" });

export default async function AttendanceAlerts() {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const result = await createAdminSupabase().rpc("teacher_attendance_alerts", {
    p_user_id: actor.id, p_session_id: actor.sessionId,
  });
  const parsed = alerts.safeParse(result.data);

  return <section className="max-w-3xl">
    <WorkspaceHeading>Attendance alerts</WorkspaceHeading>
    {result.error || !parsed.success ? <p role="alert">The attendance alerts are unavailable.</p> : (
      parsed.data.length ? <ul className="grid gap-3">{parsed.data.map((alert) => <li key={alert.id} className="rounded-2xl border border-border bg-card p-5">
        <h2 className="break-all font-semibold">{alert.email ?? "Student account"}</h2>
        <p className="text-sm text-muted-foreground">{alert.batch} · {date.format(new Date(alert.created_at))}</p>
        <p className="mt-2 text-sm">Two consecutive absences</p>
        {alert.reviewed_at ? <p className="mt-2 text-sm">Reviewed{alert.follow_up ? ` · ${alert.follow_up}` : ""}</p>
          : <ReviewAttendanceAlertForm id={alert.id} />}
      </li>)}</ul> : <EmptyState>No repeated-absence alerts.</EmptyState>
    )}
  </section>;
}
