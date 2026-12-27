import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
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

export default async function LessonPapers({ searchParams }: { searchParams: Promise<{ lesson?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect("/papers");
  const result = await createAdminSupabase().rpc("teacher_paper_setup", {
    p_user_id: actor.id, p_session_id: actor.sessionId,
  });
  const parsed = setup.safeParse(result.data);
  const { lesson } = await searchParams;
  if (!lesson) redirect("/papers");
  if (!result.error && parsed.success && !parsed.data.some((batch) => batch.groups.some((group) => group.id === lesson))) notFound();
  const batch = parsed.success ? parsed.data.find((item) => item.groups.some((group) => group.id === lesson)) : undefined;

  return <section>
    <WorkspaceHeading>Paper group settings</WorkspaceHeading>
    <Link href={`/papers?lesson=${encodeURIComponent(lesson)}`} className={link}>Back to group</Link>
    {result.error || !batch ? <p role="alert">Group settings are unavailable.</p> : <div className="grid gap-4">
              {batch.groups.filter((group) => group.id === lesson).map((group) => <article className={panel} key={group.id}>
                <div className="flex flex-wrap items-center justify-between gap-x-4">
                  <h2 className="break-words text-lg font-semibold">{group.title}</h2>

                </div>
                <details className="mb-3 rounded-lg border border-border px-3 py-2">
                  <summary className="cursor-pointer text-sm font-semibold text-primary">Rename group</summary>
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
                  </details> : null}
                </li>)}</ul>
                <details className="rounded-lg border border-border p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-primary">Add a paper</summary>
                  <div className="mt-3"><LessonPaperEditor id={randomUUID()} lesson={group.id} /></div>
                </details>
              </article>)}
    </div>}
  </section>;
}
