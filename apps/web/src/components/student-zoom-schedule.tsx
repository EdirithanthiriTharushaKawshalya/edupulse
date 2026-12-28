import { FilterTabs, ClassStatus, EmptyState } from "@edupulse/ui";
import Link from "next/link";
import { z } from "zod";
import { zoomMeetingUrl } from "@edupulse/validation";
import { WorkspaceHeading } from "@/components/workspace";
import { createAdminSupabase } from "@/lib/supabase/server";

const classes = z.array(z.object({
  id: z.uuid(), title: z.string(), batch: z.string(), starts_at: z.iso.datetime({ offset: true }),
  state: z.enum(["UPCOMING", "LIVE", "FINISHED", "CANCELLED"]), meeting_url: zoomMeetingUrl.nullable().catch(null),
}));
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

export async function StudentZoomSchedule({ actor, past }: { actor: { id: string; sessionId: string }; past: boolean }) {
  const result = await createAdminSupabase().rpc("student_zoom_schedule", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_past: past,
  });
  const parsed = classes.safeParse(result.data);
  return <section>
    <WorkspaceHeading>Zoom classes</WorkspaceHeading>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border">
      <FilterTabs aria-label="Class views">
        {[{ label: "Upcoming", href: "/zoom", current: !past }, { label: "Class history", href: "/zoom?view=finished", current: past }]
          .map(({ label, href, current }) => <Link key={href} href={href} aria-current={current ? "page" : undefined}
           >{label}</Link>)}
      </FilterTabs>
      <Link href="/recordings" className="py-3 text-sm font-medium text-primary underline">Browse recordings</Link>
    </div>
    {result.error || !parsed.success ? <p role="alert">The class schedule is unavailable.</p> : (
      parsed.data.length ? <ul className="grid gap-3 sm:grid-cols-2">{parsed.data.map((item) => (
        <li key={item.id} className="min-w-0 rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="min-w-0 break-words text-sm text-muted-foreground">{item.batch}</p><ClassStatus state={item.state} /></div>
          <h2 className="mt-1 break-words text-lg font-semibold">{item.title}</h2>
          <time className="text-sm text-muted-foreground" dateTime={item.starts_at}>{date.format(new Date(item.starts_at))}</time>
          {item.meeting_url && <a href={item.meeting_url} target="_blank" rel="noreferrer" className="web-action mt-3" data-tone="positive">Join Zoom</a>}
        </li>
      ))}</ul> : <EmptyState>{past ? "No completed or cancelled classes yet." : "No Zoom sessions are available to you right now."}</EmptyState>
    )}
  </section>;
}
