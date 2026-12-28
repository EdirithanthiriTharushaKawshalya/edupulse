import { EmptyState, GroupSubmissionStatus, StatusBadge } from "@edupulse/ui";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { finalizedGroupSubmissionState, workspaceUploadStates } from "@edupulse/validation";
import { PaperUpload } from "@/components/auth/paper-upload";
import { AssignPaper, VerifyStudentPdf } from "@/components/paper-work-forms";
import { ActionDialog } from "@/components/action-dialog";
import { PaperGroupHeader, PaperSubmissionActions } from "@/components/paper-group-layout";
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
const uploadMessage: Partial<Record<string, string>> = {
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

  const navigation = <PaperGroupHeader title={selected?.title ?? "Papers without a group"} batch={selected?.batch}
    group={actor.role === "teacher" ? selected?.id : undefined} view={markedView ? "marked" : "submissions"} />;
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
  const states = workspaceUploadStates.safeParse(availability?.data);
  const now = new Date().getTime();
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
        {cards.length > 0 && <ul className="grid items-start gap-4 xl:grid-cols-2">{cards.map((item) => <li key={item.id} className={`${panel} only:col-span-full only:max-w-3xl`}>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 className="min-w-0 break-words text-lg font-semibold">{item.title}</h2>
            <span className="status-badge" data-tone={item.released || item.state === "SUBMITTED" ? "positive" : "neutral"}>{item.released ? "Released"
              : item.state === "SUBMITTED" ? "Marked · Ready for review"
                : !item.reviewed ? item.code ? "Needs anonymity review" : "Needs assignment"
                  : item.state === "RETURNED" ? "Returned for correction"
                    : item.marking_version > 0 ? "Marking in progress" : "Awaiting marking"}</span>
          </div>
          <p className="mt-2 break-words text-sm text-muted-foreground">{item.batch}{item.lesson ? ` · ${item.lesson}` : ""} · {item.student ?? "Student account"}</p>
          <p className="mt-1 text-sm">{date.format(new Date(item.accepted))} · {item.eligibility === "LATE" ? "Late" : "On time"}</p>
          {(item.marker_email || item.code) && <p className="mt-2 break-words text-sm"><strong>Marker:</strong> {item.marker_email ?? "Assigned marker"}
            {item.assigned_at && <span className="text-muted-foreground"> · Assigned {date.format(new Date(item.assigned_at))}</span>}</p>}
          <PaperSubmissionActions submission={item.id} reviewPaper={!selected ? item.paper_id : undefined}>
            {!item.reviewed && item.state !== "SUBMITTED" && !item.released &&
              <ActionDialog label={item.marker_id ? "Change marker" : "Assign marker"} icon="edit">
                <AssignPaper submission={item.id} currentMarker={item.marker_id ?? null} markers={item.markers} lesson={lesson} />
              </ActionDialog>}
          </PaperSubmissionActions>
        </li>)}</ul>}
        {!cards.length && !verification.length && <EmptyState>No submissions yet.</EmptyState>}
      </>;
    })()}
    {actor.role === "marker" && (() => {
      const parsed = markerQueue.safeParse(result.data);
      if (!parsed.success) return <p role="alert">Assigned scripts could not be loaded.</p>;
      const items = parsed.data.filter(belongs);
      return items.length ? <ul className="grid gap-4 xl:grid-cols-2">{items.map((item) => <li key={item.id} className={panel}>
        <h2 className="font-semibold">{item.title}</h2>
        <p className="break-words text-sm text-muted-foreground">{item.lesson ? `${item.lesson} · ` : ""}{item.code}</p>
        <StatusBadge className="mt-2" tone={item.state === "SUBMITTED" ? "positive" : item.state === "RETURNED" ? "warning" : "neutral"}>
          {item.state === "SUBMITTED" ? "Submitted" : item.state === "RETURNED" ? "Returned for correction" : "To mark"}
        </StatusBadge>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a href={`/papers/pdf/${item.id}`} className={link}>Download anonymous PDF</a>
          <Link href={`/papers/mark/${item.id}${selected ? `?lesson=${selected.id}` : ""}`} className={link}>Open marking form</Link>
        </div>
      </li>)}</ul> : <EmptyState>No reviewed scripts are assigned to you.</EmptyState>;
    })()}
    {actor.role === "student" && (() => {
      const parsed = studentQueue.safeParse(result.data);
      if (!parsed.success) return <p role="alert">Your papers could not be loaded.</p>;
      const items = parsed.data.filter(belongs);
      return items.length ? <ul className="grid gap-4 xl:grid-cols-2">{items.map((item) => {
        const status = states.success ? states.data[item.id] : undefined;
        const finalState = finalizedGroupSubmissionState(item, status);
        const closesAt = item.lesson_group_id ? item.deadline : item.late_until;
        const windowClosed = Date.parse(closesAt) <= now;
        return <li key={item.id} className={panel}>
        <h2 className="font-semibold">{item.title}</h2>
        <p className="text-sm text-muted-foreground">{item.batch}{item.lesson ? ` · ${item.lesson}` : ""} · Due {date.format(new Date(item.deadline))}</p>
        {item.instructions && <details className="mt-2 rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-semibold text-primary">Paper instructions</summary><p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.instructions}</p></details>}
        {item.accepted && <StatusBadge className="mt-3" tone={item.eligibility === "LATE" ? "warning" : "positive"}>
          Submission accepted {date.format(new Date(item.accepted))} · {item.eligibility === "LATE" ? "Late" : "On time"}
        </StatusBadge>}
        {!finalState && item.pending_scan && <StatusBadge className="mt-3" tone="warning">PDF awaiting verification</StatusBadge>}
        {finalState ? <GroupSubmissionStatus state={finalState} /> : windowClosed
          ? <p className="mt-3 text-sm text-muted-foreground">The submission deadline has passed.</p>
          : item.can_submit && (!status || status === "OPEN") &&
            <PaperUpload assignmentId={item.id} finalOnUpload={Boolean(item.lesson_group_id)} closesAt={closesAt} />}
        {!finalState && !windowClosed && status && uploadMessage[status] && <p className="mt-2 text-sm text-muted-foreground">{uploadMessage[status]}</p>}
        {!finalState && !windowClosed && !status && !item.can_submit && !item.accepted && !item.pending_scan && <p className="mt-2 text-sm text-muted-foreground">Uploads are unavailable if the submission window is closed or learning access is restricted.</p>}
        {item.released_at && item.score_hundredths !== null && item.available_hundredths !== null && <div className="mt-3 rounded-xl bg-muted p-3">
          <p className="font-semibold">Released mark: {item.score_hundredths / 100} / {item.available_hundredths / 100}</p>
          {item.feedback && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{item.feedback}</p>}
        </div>}
      </li>;
      })}</ul> : <EmptyState>No papers are assigned to you yet.</EmptyState>;
    })()}
  </section>;
}
