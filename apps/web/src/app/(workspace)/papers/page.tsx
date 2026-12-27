import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PaperUpload } from "@/components/auth/paper-upload";
import { AssignPaper, VerifyStudentPdf } from "@/components/paper-work-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { PaperGroupIndex, paperGroups } from "@/components/paper-group-index";
import { AssignGroupScripts } from "@/components/paper-group-forms";
import { PaperGroupMarked } from "@/components/paper-group-marked";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const time = z.iso.datetime({ offset: true });
const base = z.object({ id: z.uuid(), title: z.string(), lesson: z.string().nullish(), lesson_group_id: z.uuid().nullish() });
const teacherQueue = z.array(base.extend({
  paper_id: z.uuid(), batch: z.string(), student: z.string().nullable(), accepted: time, eligibility: z.string(),
  code: z.string().nullable(), state: z.string().nullable(), reviewed: z.boolean(),
  marker_id: z.uuid().nullish(), marker_email: z.string().nullish(), assigned_at: time.nullish(),
  marking_version: z.number().int().default(0), released: z.boolean().default(false),
  markers: z.array(z.object({ id: z.uuid(), email: z.string().nullable() })),
}));
const markerQueue = z.array(base.extend({ code: z.string(), state: z.string(), assigned_at: time }));
const pendingUploads = z.array(base.extend({ batch: z.string(), student: z.string().nullable(), uploaded: time }));
const studentQueue = z.array(base.extend({
  instructions: z.string().nullish(),
  batch: z.string(), deadline: time, late_until: time, can_submit: z.boolean(), accepted: time.nullable(),
  eligibility: z.string().nullable(), pending_scan: z.boolean().default(false), score_hundredths: z.number().nullable(), available_hundredths: z.number().nullable(),
  released_at: time.nullable(), feedback: z.string().nullable(),
}));
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
const uploadState = z.record(z.uuid(), z.enum(["OPEN", "ACCESS_RESTRICTED", "WINDOW_CLOSED", "REPLACEMENT_LOCKED"]));
const uploadMessage = {
  ACCESS_RESTRICTED: "Learning access is restricted for this batch. Contact your teacher about your access.",
  WINDOW_CLOSED: "The submission window has closed.",
  REPLACEMENT_LOCKED: "This accepted submission can no longer be replaced.",
};
const panel = "min-w-0 rounded-2xl border border-border bg-card p-5 shadow-sm";
const link = "inline-flex min-h-11 items-center text-sm font-semibold text-primary underline";
export default async function Papers({ searchParams }: { searchParams: Promise<{ view?: string; updated?: string; lesson?: string; batch?: string; paper?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role === "technical_admin") redirect("/dashboard/technical_admin");
  const params = await searchParams;
  const lesson = z.uuid().safeParse(params.lesson).data ?? null;
  const older = params.view === "older";
  const markedView = actor.role === "teacher" && params.view === "marked";
  const admin = createAdminSupabase();
  const scope = { p_user_id: actor.id, p_session_id: actor.sessionId };
  const groups = await admin.rpc("paper_lesson_groups_for_actor", scope);
  const lessons = paperGroups.safeParse(groups.data);
  const selected = lessons.success ? lessons.data.find((group) => group.id === lesson) : undefined;
  if (!selected && !older) {
    return <PaperGroupIndex actor={actor} available={!groups.error && lessons.success ? lessons.data : null}
      batchId={z.uuid().safeParse(params.batch).data} />;
  }

  const navigation = <>
    <Link href="/papers" className={`${link} mb-2`}>All paper groups</Link>
    <WorkspaceHeading>{selected?.title ?? "Papers without a group"}</WorkspaceHeading>
    {selected && <p className="mb-3 text-sm text-muted-foreground">{selected.batch}</p>}
    {selected && actor.role === "teacher" && <nav aria-label="Paper group" className="mb-5 flex flex-wrap gap-4 border-b border-border">
      <Link href={`/papers?lesson=${selected.id}`} aria-current={markedView ? undefined : "page"} className={link}>Submissions</Link>
      <Link href={`/papers?lesson=${selected.id}&view=marked`} aria-current={markedView ? "page" : undefined} className={link}>Marked papers</Link>
      <Link href={`/papers/setup?lesson=${selected.id}`} className={link}>Group settings</Link>
    </nav>}
  </>;
  if (selected && markedView) return <section>{navigation}
    <PaperGroupMarked actor={actor} lesson={selected.id} paper={z.uuid().safeParse(params.paper).data} />
  </section>;

  const [initial, pending, availability] = await Promise.all([
    admin.rpc(actor.role === "teacher" ? "teacher_grouped_paper_progress" : "grouped_paper_work_queue", { ...scope, p_lesson: lesson }),
    actor.role === "teacher" ? admin.rpc("teacher_grouped_pending_uploads", { ...scope, p_lesson: lesson }) : null,
    actor.role === "student" ? admin.rpc("student_paper_upload_states", scope) : null,
  ]);
  const result = older && initial.error?.code === "PGRST202" ? await admin.rpc("paper_work_queue", scope) : initial;
  const uploads = older && pending?.error?.code === "PGRST202" ? await admin.rpc("pending_teacher_paper_uploads", scope) : pending;
  const queued = pendingUploads.safeParse(uploads?.data);
  const states = uploadState.safeParse(availability?.data);
  const belongs = (item: { lesson_group_id?: string | null }) => selected ? item.lesson_group_id === selected.id : !item.lesson_group_id;
  if (result.error || !result.data) return <section>{navigation}
    <p role="alert">Paper records are unavailable. Check that the paper workspace database updates have been applied.</p>
  </section>;

  return <section>
    {navigation}
    {params.updated === "created" && <p role="status" className="mb-4 text-sm">Group created. Eligible students can now submit.</p>}
    {actor.role === "teacher" && (() => {
      const parsed = teacherQueue.safeParse(result.data);
      if (!parsed.success) return <p role="alert">Submissions could not be loaded.</p>;
      const cards = parsed.data.filter(belongs);
      const verification = queued.success ? queued.data.filter(belongs) : [];
      const assignable = cards.filter((item) => !item.reviewed && !item.marker_id && item.state !== "SUBMITTED" && !item.released);
      const markers = assignable[0]?.markers ?? [];
      return <>
        {params.updated === "assigned" && <p role="status" className="mb-4 text-sm">Marker assigned.</p>}
        {selected && assignable.length > 0 && markers.length > 0 && <details className={`${panel} mb-4`}>
          <summary className="cursor-pointer font-semibold text-primary">Assign scripts from this group</summary>
          <AssignGroupScripts lesson={selected.id} candidates={assignable} markers={markers} />
        </details>}
        {verification.length > 0 && <section className="mb-5 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">Awaiting PDF verification</h2>
          <ul className="mt-2 divide-y divide-border">{verification.map((item) => <li key={item.id} className="py-2 text-sm">
            <p className="font-medium">{item.title}</p>
            <p className="break-words text-muted-foreground">{item.batch}{item.lesson ? ` · ${item.lesson}` : ""} · {item.student ?? "Student account"} · {date.format(new Date(item.uploaded))}</p>
            <VerifyStudentPdf asset={item.id} />
          </li>)}</ul>
        </section>}
        {cards.length > 0 && <ul className="grid gap-4 xl:grid-cols-2">{cards.map((item) => <li key={item.id} className={panel}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="font-semibold">{item.title}</h2>
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">{item.released ? "Released"
              : item.state === "SUBMITTED" ? "Marked · Ready for review"
                : !item.reviewed ? item.code ? "Needs anonymity review" : "Needs assignment"
                  : item.state === "RETURNED" ? "Returned for correction"
                    : item.marking_version > 0 ? "Marking in progress" : "Awaiting marking"}</span>
          </div>
          <p className="break-words text-sm text-muted-foreground">{item.batch}{item.lesson ? ` · ${item.lesson}` : ""} · {item.student ?? "Student account"}</p>
          <p className="mt-1 text-sm">{date.format(new Date(item.accepted))} · {item.eligibility === "LATE" ? "Late" : "On time"}</p>
          {(item.marker_email || item.code) && <p className="mt-2 break-all text-sm"><strong>Marker:</strong> {item.marker_email ?? "Assigned marker"}
            {item.assigned_at && <span className="text-muted-foreground"> · Assigned {date.format(new Date(item.assigned_at))}</span>}</p>}
          <details className="mt-3 border-t border-border pt-2">
            <summary className="cursor-pointer text-sm font-semibold text-primary">Submission actions</summary>
            <div className="flex flex-wrap gap-x-4">
              <a href={`/papers/pdf/${item.id}`} className={link}>Download original PDF</a>
              {!selected && <Link href={`/papers/review/${item.paper_id}`} className={link}>Review marks</Link>}
            </div>
            {!item.reviewed && item.state !== "SUBMITTED" && !item.released &&
              <AssignPaper submission={item.id} currentMarker={item.marker_id ?? null} markers={item.markers} lesson={lesson} />}
          </details>
        </li>)}</ul>}
        {!cards.length && !verification.length && <p className={panel}>No submissions yet.</p>}
      </>;
    })()}
    {actor.role === "marker" && (() => {
      const parsed = markerQueue.safeParse(result.data);
      if (!parsed.success) return <p role="alert">Assigned scripts could not be loaded.</p>;
      const items = parsed.data.filter(belongs);
      return items.length ? <ul className="grid gap-4 xl:grid-cols-2">{items.map((item) => <li key={item.id} className={panel}>
        <h2 className="font-semibold">{item.title}</h2>
        <p className="break-words text-sm text-muted-foreground">{item.lesson ? `${item.lesson} · ` : ""}{item.code} · {item.state === "SUBMITTED" ? "Submitted" : "To mark"}</p>
        <div className="flex flex-wrap gap-x-4">
          <a href={`/papers/pdf/${item.id}`} className={link}>Download anonymous PDF</a>
          <Link href={`/papers/mark/${item.id}${selected ? `?lesson=${selected.id}` : ""}`} className={link}>Open marking form</Link>
        </div>
      </li>)}</ul> : <p>No reviewed scripts are assigned to you.</p>;
    })()}
    {actor.role === "student" && (() => {
      const parsed = studentQueue.safeParse(result.data);
      if (!parsed.success) return <p role="alert">Your papers could not be loaded.</p>;
      const items = parsed.data.filter(belongs);
      return items.length ? <ul className="grid gap-4 xl:grid-cols-2">{items.map((item) => {
        const status = states.success ? states.data[item.id] : undefined;
        return <li key={item.id} className={panel}>
        <h2 className="font-semibold">{item.title}</h2>
        <p className="text-sm text-muted-foreground">{item.batch}{item.lesson ? ` · ${item.lesson}` : ""} · Due {date.format(new Date(item.deadline))}</p>
        {item.instructions && <details className="mt-2 rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-semibold text-primary">Paper instructions</summary><p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.instructions}</p></details>}
        {item.accepted && <p className="mt-2 text-sm">Submission accepted {date.format(new Date(item.accepted))} · {item.eligibility === "LATE" ? "Late" : "On time"}</p>}
        {item.pending_scan && <p className="mt-2 text-sm text-muted-foreground">An uploaded PDF is awaiting verification.</p>}
        {item.can_submit && (!status || status === "OPEN") && <PaperUpload assignmentId={item.id} />}
        {status && status !== "OPEN" && <p className="mt-2 text-sm text-muted-foreground">{uploadMessage[status]}</p>}
        {!status && !item.can_submit && !item.accepted && !item.pending_scan && <p className="mt-2 text-sm text-muted-foreground">Uploads are unavailable if the submission window is closed or learning access is restricted.</p>}
        {item.released_at && item.score_hundredths !== null && item.available_hundredths !== null && <div className="mt-3 rounded-xl bg-muted p-3">
          <p className="font-semibold">Released mark: {item.score_hundredths / 100} / {item.available_hundredths / 100}</p>
          {item.feedback && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{item.feedback}</p>}
        </div>}
      </li>;
      })}</ul> : <p>No papers are assigned to you yet.</p>;
    })()}
  </section>;
}
