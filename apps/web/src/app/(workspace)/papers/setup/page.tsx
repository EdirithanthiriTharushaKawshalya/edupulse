import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LessonGroupEditor, LessonPaperEditor, PublishLessonPaper } from "@/components/lesson-paper-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const paper = z.object({
  id: z.uuid(), title: z.string(), status: z.enum(["DRAFT", "RELEASED", "ARCHIVED"]),
  deadline: z.iso.datetime({ offset: true }), instructions: z.string().nullable(),
});
const setup = z.array(z.object({
  id: z.uuid(), name: z.string(), groups: z.array(z.object({ id: z.uuid(), title: z.string(), papers: z.array(paper) })),
}));
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
const localTime = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo",
});
const panel = "rounded-2xl border border-border bg-card p-5 shadow-sm";
const link = "inline-flex min-h-11 items-center text-sm font-semibold text-primary underline";

export default async function LessonPapers({ searchParams }: { searchParams: Promise<{ batch?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect("/papers");
  const result = await createAdminSupabase().rpc("teacher_paper_setup", {
    p_user_id: actor.id, p_session_id: actor.sessionId,
  });
  const parsed = setup.safeParse(result.data);
  const { batch: selected } = await searchParams;
  const batch = parsed.success ? parsed.data.find((item) => item.id === selected) ?? parsed.data[0] : undefined;

  return <section>
    <WorkspaceHeading>Lesson papers</WorkspaceHeading>
    <div className="mb-4 flex flex-wrap gap-x-5">
      <Link href="/papers" className={link}>Submissions</Link>
      <Link href="/papers/results" className={link}>Release marks</Link>
    </div>
    {result.error || !parsed.success ? <p role="alert">The lesson setup is unavailable. Check that the lesson groups database update is installed.</p>
      : !batch ? <p>Create a batch before adding lesson papers. <Link href="/teaching" className={link}>Open Batches</Link></p>
        : <>
          <form action="/papers/setup" className="mb-5 flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm font-semibold">Batch
              <select name="batch" defaultValue={batch.id} className="min-h-11 rounded-lg border border-border bg-card px-3">
                {parsed.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <button className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">View batch</button>
          </form>
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="grid gap-4">
              {!batch.groups.length && <p className={panel}>No lesson groups in this batch yet.</p>}
              {batch.groups.map((group) => <article className={panel} key={group.id}>
                <div className="flex flex-wrap items-center justify-between gap-x-4">
                  <h2 className="break-words text-lg font-semibold">{group.title}</h2>
                  <Link className={link} href={`/papers?lesson=${group.id}`}>View submissions</Link>
                </div>
                <details className="mb-3 rounded-lg border border-border px-3 py-2">
                  <summary className="cursor-pointer text-sm font-semibold text-primary">Rename lesson group</summary>
                  <div className="mt-2"><LessonGroupEditor batch={batch.id} id={group.id} title={group.title} /></div>
                </details>
                <ul className="mb-4 divide-y divide-border">{group.papers.map((item) => <li className="py-3" key={item.id}>
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-sm text-muted-foreground">{item.status === "DRAFT" ? "Draft" : item.status === "ARCHIVED" ? "Archived" : "Published"} · Due {date.format(new Date(item.deadline))}</p>
                  {item.status === "DRAFT" ? <details className="mt-2 rounded-lg border border-border p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-primary">Edit or publish</summary>
                    <div className="mt-3">
                      <LessonPaperEditor id={item.id} lesson={group.id} paper={{
                        title: item.title, deadlineLocal: localTime.format(new Date(item.deadline)).replace(" ", "T"), instructions: item.instructions,
                      }} />
                      <PublishLessonPaper id={item.id} />
                    </div>
                  </details> : <Link href={`/papers/review/${item.id}`} className={link}>Review or release marks</Link>}
                </li>)}</ul>
                <details className="rounded-lg border border-border p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-primary">Add a paper</summary>
                  <div className="mt-3"><LessonPaperEditor id={randomUUID()} lesson={group.id} /></div>
                </details>
              </article>)}
            </div>
            <aside className={panel}>
              <h2 className="mb-3 font-semibold">New lesson group</h2>
              <LessonGroupEditor key={batch.id} batch={batch.id} id={randomUUID()} />
            </aside>
          </div>
        </>}
  </section>;
}
