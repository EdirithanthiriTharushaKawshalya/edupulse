import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LessonFilter, lessonFilters } from "@/components/paper-lesson-filter";
import { ReleasePaper } from "@/components/paper-work-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { releaseBlockers, releaseQueueSchema } from "@/features/papers/release-queue";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

export default async function ResultsReleaseQueue({ searchParams }: { searchParams: Promise<{ lesson?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect("/papers");
  const lesson = z.uuid().safeParse((await searchParams).lesson).data ?? null;
  const admin = createAdminSupabase();
  const scope = { p_user_id: actor.id, p_session_id: actor.sessionId };
  const [grouped, groups] = await Promise.all([
    admin.rpc("teacher_lesson_release_queue", { ...scope, p_lesson: lesson }),
    admin.rpc("paper_lesson_groups_for_actor", scope),
  ]);
  const result = grouped.error?.code === "PGRST202" ? await admin.rpc("teacher_result_release_queue", scope) : grouped;
  const queue = releaseQueueSchema.safeParse(result.data);
  const lessons = lessonFilters.safeParse(groups.data);

  return <section>
    <WorkspaceHeading>Release marks</WorkspaceHeading>
    <Link href="/papers" className="mb-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Back to paper submissions</Link>
    <LessonFilter action="/papers/results" current={lesson} lessons={lessons.success ? lessons.data : []} />
    {result.error || !queue.success ? <p role="alert">The release queue is unavailable. Check that the result release database update is installed.</p>
      : queue.data.length ? <ul className="grid gap-4 xl:grid-cols-2">{queue.data.map((item) => {
        const blocked = releaseBlockers(item);
        const status = !item.closed ? "Submissions open" : item.ready > 0
          ? blocked ? "Some results ready" : "Ready to release"
          : blocked ? "Waiting for marking or verification" : item.released ? "Released" : "No submissions";
        return <li key={item.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><h2 className="font-semibold">{item.title}</h2><p className="text-sm text-muted-foreground">{item.batch}{item.lesson ? ` · ${item.lesson}` : ""}</p></div>
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">{status}</span>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {[["Ready", item.ready], ["Waiting", blocked], ["No submission", item.missing], ["Released", item.released]].map(([label, count]) => (
              <div key={label} className="rounded-lg border border-border p-2"><dt>{label}</dt><dd className="text-lg font-semibold">{count}</dd></div>
            ))}
          </dl>
          {!item.closed && <p className="mt-3 text-sm text-muted-foreground">Submissions close {date.format(new Date(item.closes_at))}.</p>}
          {item.last_released_at && <p className="mt-3 text-sm text-muted-foreground">Last release {date.format(new Date(item.last_released_at))}.</p>}
          <Link href={`/papers/review/${item.id}${lesson ? `?lesson=${lesson}` : ""}`} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Review marks</Link>
          {item.closed && item.ready > 0 && !blocked && <details className="mt-2 rounded-lg border border-border p-3">
            <summary className="cursor-pointer text-sm font-semibold text-primary">Release without opening review</summary>
            <div className="mt-2"><ReleasePaper paper={item.id} count={item.ready} mode="complete" /></div>
          </details>}
        </li>;
      })}</ul> : <p>No published papers in your batches yet.</p>}
  </section>;
}
