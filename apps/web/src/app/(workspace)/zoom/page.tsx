import { z } from "zod";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { zoomRecordingUrl, zoomMeetingUrl } from "@edupulse/validation";
import { AddZoomSessionForm, ClassResourceForm } from "@/components/auth/teaching-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { StudentZoomSchedule } from "@/components/student-zoom-schedule";
import { getTeacherBatches, getTeacherUpcomingZoomSession } from "@/features/batches/server/teacher-batches";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";

const dateTime = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
const dateInput = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Colombo" });
const localStart = new Intl.DateTimeFormat("sv-SE", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Colombo",
});
const states = { upcoming: "Upcoming", finished: "Finished", cancelled: "Cancelled" } as const;
const panel = "rounded-2xl border border-border bg-card p-5 shadow-sm";

export default async function TeacherZoom({ searchParams }: { searchParams: Promise<{ batch?: string; view?: string; created?: string }> }) {
  const actor = await requireWorkspaceActor();
  const params = await searchParams;
  if (actor.role === "student") return <StudentZoomSchedule actor={actor} past={params.view === "finished"} />;
  if (actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const batches = await getTeacherBatches(actor);
  const selected = batches?.find(({ id }) => id === params.batch);
  const defaultBatch = selected ?? batches?.[0];
  const view = params.view === "finished" || params.view === "cancelled" ? params.view : "upcoming";
  const visibleBatches = selected ? [selected] : batches ?? [];
  const sessions = visibleBatches.flatMap((batch) =>
    batch.classes.map((item) => ({ ...item, batchId: batch.id, batchName: batch.name })),
  );
  const available = sessions.filter((item) => item.state === "UPCOMING" || item.state === "LIVE")
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const createdId = z.uuid().safeParse(params.created).data;
  let created = view === "upcoming" ? available.find((item) => item.id === createdId) : undefined;
  if (!created && view === "upcoming" && selected && createdId) {
    const saved = await getTeacherUpcomingZoomSession(actor, selected.id, createdId);
    if (saved) created = { ...saved, batchId: selected.id, batchName: selected.name };
  }
  const visible = view === "upcoming"
    ? created ? [created, ...available.filter((item) => item.id !== created.id)] : available
    : sessions.filter((item) => item.state === (view === "finished" ? "FINISHED" : "CANCELLED"))
      .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));

  return (
    <section>
      <WorkspaceHeading>Zoom</WorkspaceHeading>
      {!batches ? <p role="alert">Zoom classes are unavailable.</p> : !defaultBatch ? (
        <p className={panel}>Create a <Link className="text-primary underline" href="/teaching">batch</Link> before adding a Zoom session.</p>
      ) : <>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <form action="/zoom" className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm font-medium">Batch
              <select name="batch" defaultValue={selected?.id ?? ""} className="min-h-11 rounded-lg border border-border bg-card px-3">
                <option value="">All batches</option>
                {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
              </select>
            </label>
            <input type="hidden" name="view" value={view} />
            <button className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Apply filter</button>
          </form>

        </div>
        {created && <p role="status" className="mb-4 text-sm text-emerald-700">Zoom session shared with {created.batchName}.</p>}
        {createdId && !created && <p role="status" className="mb-4 text-sm">The submitted session could not be verified in Upcoming.</p>}
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
          <div>
            <nav aria-label="Zoom session views" className="mb-4 flex flex-wrap gap-1 border-b border-border">
              {Object.entries(states).map(([key, label]) => {
                const current = view === key;
                return <Link key={key} href={`/zoom?${new URLSearchParams(selected ? { batch: selected.id, view: key } : { view: key })}`} aria-current={current ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold ${current ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-primary"}`}>{label}</Link>;
              })}
            </nav>
            {visible.length ? (
              <ul className="grid gap-3">{visible.map((item) => {
                const meeting = zoomMeetingUrl.safeParse(item.meeting_url);
                const recording = zoomRecordingUrl.safeParse(item.recording_url);
                return <li key={item.id} className={panel}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="break-words font-semibold">{item.title}</h2>
                      <p className="text-sm text-muted-foreground">{item.batchName} / {dateTime.format(new Date(item.starts_at))}</p>
                    </div>
                    <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                      {item.state === "LIVE" ? "In progress" : view === "upcoming" ? meeting.success ? "Link shared" : "Needs Zoom link" : states[view]}
                    </span>
                  </div>
                  {view === "upcoming" && meeting.success && <a href={meeting.data} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center font-medium text-primary underline">Open Zoom meeting</a>}
                  {view === "upcoming" && <details className="mt-2">
                    <summary className="cursor-pointer text-sm font-medium text-primary">Cancel class</summary>
                    <ClassResourceForm id={item.id} upcoming />
                  </details>}
                  {view === "finished" && <>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                      {recording.success ? <a href={recording.data} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">Open saved recording</a>
                        : <p className="text-sm text-muted-foreground">{item.recording_url ? "Recording link needs updating" : "No recording shared"}</p>}
                      <Link href={`/teaching/attendance/${item.id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">Attendance</Link>
                    </div>
                    {recording.success && <p className="text-sm text-muted-foreground">
                      {item.recording_title || item.title}{item.recording_expires_at ? ` · Expiry: ${dateInput.format(new Date(item.recording_expires_at))}` : " · No recording-specific expiry"}
                    </p>}
                    <Link href={`/recordings?batch=${item.batchId}&class=${item.id}${item.recording_url ? "" : "&view=missing"}`} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">
                      Manage recordings
                    </Link>
                  </>}
                </li>;
              })}</ul>
            ) : <p className={panel}>No {view} sessions{selected ? ` for ${selected.name}` : ""}.</p>}
          </div>
          <section className={panel}>
            <h2 className="mb-3 text-lg font-semibold">Schedule a Zoom session</h2>
            <AddZoomSessionForm key={`${defaultBatch.id}:${createdId ?? ""}`} id={randomUUID()} batches={batches} selected={defaultBatch.id}
              startsAt={localStart.format(new Date()).replace(" ", "T")} />
          </section>
        </div>
      </>}
    </section>
  );
}
