import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { LessonGroupEditor, LessonPaperEditor, PaperGroupDeadlineEditor, PublishLessonPaper } from "@/components/lesson-paper-forms";
import { PaperGroupHeader } from "@/components/paper-group-layout";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const paper = z.object({
  id: z.uuid(), title: z.string(), status: z.enum(["DRAFT", "RELEASED", "ARCHIVED"]),
  deadline: z.iso.datetime({ offset: true }), instructions: z.string().nullable(),
});
const setup = z.array(z.object({
  id: z.uuid(), name: z.string(), groups: z.array(z.object({ id: z.uuid(), title: z.string(), deadline: z.iso.datetime({ offset: true }).nullish(), papers: z.array(paper) })),
}));
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
const localTime = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo",
});
const panel = "rounded-2xl border border-border bg-card p-5 shadow-sm";

export default async function LessonPapers({ searchParams }: { searchParams: Promise<{ lesson?: string; updated?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect("/papers");
  const result = await createAdminSupabase().rpc("teacher_paper_setup", {
    p_user_id: actor.id, p_session_id: actor.sessionId,
  });
  const parsed = setup.safeParse(result.data);
  const { lesson, updated } = await searchParams;
  if (!lesson) redirect("/papers");
  if (!result.error && parsed.success && !parsed.data.some((batch) => batch.groups.some((group) => group.id === lesson))) notFound();
  const batch = parsed.success ? parsed.data.find((item) => item.groups.some((group) => group.id === lesson)) : undefined;

  const now = new Date().getTime();
  const markedPapers = `/papers?lesson=${encodeURIComponent(lesson)}&view=marked`;

  return <section>
    <PaperGroupHeader title="Paper group settings" batch={batch?.name} group={lesson} view="settings" />
    {updated === "deadline" && batch && <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-emerald-100 p-3 text-sm text-emerald-900">
      <span>Shared deadline saved.</span>
      <Link href={markedPapers} className="web-action">Go to group results</Link>
    </div>}
    {result.error || !batch ? <p role="alert">Group settings are unavailable.</p> : <div className="grid gap-4">
      {batch.groups.filter((group) => group.id === lesson).map((group) => {
        const deadline = group.deadline ? new Date(group.deadline) : null;
        const changeLocked = group.papers.some((item) => item.status === "ARCHIVED"
          || (item.status === "RELEASED" && Date.parse(item.deadline) <= now));
        const futureDeadline = deadline !== null && deadline.getTime() > now;
        return <article className={panel} key={group.id}>
          <h2 className="mb-3 break-words text-lg font-semibold">{group.title}</h2>
          <section className="mb-4 rounded-xl border border-border p-4" aria-labelledby="shared-deadline">
            <h3 id="shared-deadline" className="font-semibold">Group submission deadline</h3>
            {deadline ? <div className="mt-2 grid gap-1 text-sm">
              <p>Uploads close: <time dateTime={deadline.toISOString()}>{date.format(deadline)}</time></p>
            </div> : <p className="mt-2 text-sm text-muted-foreground">
              {group.papers.length ? "This group has no shared deadline on record. Existing paper dates are listed below."
                : "Set one deadline before adding papers. Student uploads close at that time."}
            </p>}
            {group.deadline === undefined ? <p role="alert" className="mt-3 text-sm text-destructive">
              The database update for group deadlines is missing. Ask your administrator to apply it before saving.
            </p> : changeLocked ? <p className="mt-3 text-sm text-muted-foreground">
              The deadline is locked because an archived paper or a past published deadline is in this group.
            </p> : <PaperGroupDeadlineEditor key={group.deadline ?? group.id} group={group.id}
              deadline={deadline ? localTime.format(deadline).replace(" ", "T") : undefined}
              hasPublished={group.papers.some((item) => item.status === "RELEASED")} />}
          </section>
          <details className="mb-3 rounded-lg border border-border px-3 py-2">
            <summary className="cursor-pointer text-sm font-semibold text-primary">Rename group</summary>
            <div className="mt-2"><LessonGroupEditor batch={batch.id} id={group.id} title={group.title} /></div>
          </details>
          <ul className="mb-4 divide-y divide-border">{group.papers.map((item) => <li className="py-3" key={item.id}>
            <p className="font-semibold">{item.title}</p>
            <p className="text-sm text-muted-foreground">{item.status === "DRAFT" ? "Draft" : item.status === "ARCHIVED" ? "Archived" : "Published"}
              {!deadline && <> ? Due {date.format(new Date(item.deadline))}</>}</p>
            {item.status === "DRAFT" && futureDeadline && <details className="mt-2 rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-sm font-semibold text-primary">Edit or publish</summary>
              <div className="mt-3">
                <LessonPaperEditor id={item.id} lesson={group.id} paper={{ title: item.title, instructions: item.instructions }} />
                <PublishLessonPaper id={item.id} />
              </div>
            </details>}
          </li>)}</ul>
          {futureDeadline && <details className="rounded-lg border border-border p-3">
            <summary className="cursor-pointer text-sm font-semibold text-primary">Add a paper</summary>
            <div className="mt-3"><LessonPaperEditor id={randomUUID()} lesson={group.id} /></div>
          </details>}
        </article>;
      })}
    </div>}
  </section>;
}
