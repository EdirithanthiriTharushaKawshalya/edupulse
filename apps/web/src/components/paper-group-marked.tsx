import Link from "next/link";
import { MarkedPaperReview } from "@/components/marked-paper-review";
import { ReleaseGroup } from "@/components/paper-group-forms";
import { releaseBlockers, releaseQueueSchema } from "@/features/papers/release-queue";
import { createAdminSupabase } from "@/lib/supabase/server";

export async function PaperGroupMarked({ actor, lesson, paper }: {
  actor: { id: string; sessionId: string }; lesson: string; paper?: string;
}) {
  const result = await createAdminSupabase().rpc("teacher_lesson_release_queue", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_lesson: lesson,
  });
  const queue = releaseQueueSchema.safeParse(result.data);
  if (result.error || !queue.success) return <p role="alert">Marked papers are unavailable.</p>;
  if (!queue.data.length) return <p className="text-sm">No published papers in this group yet.</p>;
  const selected = queue.data.find((item) => item.id === paper) ?? queue.data[0];
  const ready = queue.data.reduce((count, item) => count + item.ready, 0);
  const waiting = queue.data.reduce((count, item) => count + releaseBlockers(item), 0);
  const open = queue.data.some((item) => !item.closed);
  return <div className="grid gap-4">
    {queue.data.length > 1 && <nav aria-label="Papers in the group" className="flex flex-wrap gap-3">
      {queue.data.map((item) => <Link key={item.id} href={`/papers?lesson=${lesson}&view=marked&paper=${item.id}`}
        aria-current={selected.id === item.id ? "page" : undefined} className="text-sm font-medium text-primary underline">{item.title}</Link>)}
    </nav>}
    <section className="rounded-xl border border-border bg-card p-4" aria-labelledby="release-group">
      <h2 id="release-group" className="font-semibold">Release group marks</h2>
      <p className="mt-1 text-sm text-muted-foreground">{ready} ready / {waiting} still need marking or verification</p>
      {open ? <p className="mt-2 text-sm">Release opens after the submission window closes.</p>
        : waiting > 0 ? <p className="mt-2 text-sm">Finish marking and verify the remaining PDFs to release results together.</p>
          : ready > 0 ? <ReleaseGroup lesson={lesson} count={ready} />
            : <p className="mt-2 text-sm">There are no new marks to release.</p>}
    </section>
    <MarkedPaperReview actor={actor} paperId={selected.id} inGroup />
  </div>;
}
