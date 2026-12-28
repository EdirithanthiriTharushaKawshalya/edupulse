import { FilterTabs, EmptyState } from "@edupulse/ui";
import Link from "next/link";
import { MarkedPaperReview } from "@/components/marked-paper-review";
import { ReleaseGroup } from "@/components/paper-group-forms";
import { releaseBlockers, releaseQueueSchema } from "@/features/papers/release-queue";
import { createAdminSupabase } from "@/lib/supabase/server";

const closingTime = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

export async function PaperGroupMarked({ actor, lesson, paper }: {
  actor: { id: string; sessionId: string }; lesson: string; paper?: string;
}) {
  const result = await createAdminSupabase().rpc("teacher_lesson_release_queue", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_lesson: lesson,
  });
  const queue = releaseQueueSchema.safeParse(result.data);
  if (result.error || !queue.success) return <p role="alert">Marked papers are unavailable.</p>;
  if (!queue.data.length) return <EmptyState>No published papers in this group yet.</EmptyState>;
  const selected = queue.data.find((item) => item.id === paper) ?? queue.data[0];
  const ready = queue.data.reduce((count, item) => count + item.ready, 0);
  const waiting = queue.data.reduce((count, item) => count + releaseBlockers(item), 0);
  const open = queue.data.some((item) => !item.closed);
  const closesAt = Math.max(...queue.data.map((item) => Date.parse(item.closes_at)));
  const released = queue.data.reduce((count, item) => count + item.released, 0);
  const noSubmission = queue.data.reduce((count, item) => count + item.missing, 0);
  return <div className="grid gap-4">
    {queue.data.length > 1 && <FilterTabs aria-label="Papers in the group">
      {queue.data.map((item) => <Link key={item.id} href={`/papers?lesson=${lesson}&view=marked&paper=${item.id}`}
        aria-current={selected.id === item.id ? "page" : undefined}>{item.title}</Link>)}
    </FilterTabs>}
    <section className="rounded-xl border border-border bg-card p-4" aria-labelledby="release-group">
      <h2 id="release-group" className="font-semibold">Release group results</h2>
      <p className="mt-1 text-sm text-muted-foreground">{ready} ready to release ? {waiting} awaiting marking or verification ? {noSubmission} without a submission ? {released} released</p>
      {open ? <p className="mt-2 text-sm">Bulk release opens when submissions close on {closingTime.format(closesAt)} Sri Lanka time.</p>
        : ready > 0 ? <>
          {waiting > 0 && <p className="mt-2 text-sm">You can release all ready results now. Unfinished results stay private until a later release.</p>}
          <ReleaseGroup lesson={lesson} count={ready} mode={waiting > 0 ? "ready" : "complete"} />
        </> : waiting > 0 ? <p className="mt-2 text-sm">Results will be ready when marking and PDF verification are complete.</p>
          : <EmptyState className="mt-2">There are no new results to release.</EmptyState>}
    </section>
    <MarkedPaperReview actor={actor} paperId={selected.id} inGroup />
  </div>;
}
