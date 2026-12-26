import Link from "next/link";
import { redirect } from "next/navigation";
import { recordingUrl, zoomMeetingUrl } from "@edupulse/validation";
import { BatchZoomForm, ClassResourceForm, LearningExtensionForm, ZoomLinkForm } from "@/components/auth/teaching-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { StudentZoomSchedule } from "@/components/student-zoom-schedule";
import { getTeacherBatches } from "@/features/batches/server/teacher-batches";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";

const dateTime = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
const dateInput = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Colombo" });
const states = { upcoming: "Upcoming", finished: "Finished", cancelled: "Cancelled" } as const;
const panel = "rounded-2xl border border-border bg-card p-5 shadow-sm";

export default async function TeacherZoom({ searchParams }: { searchParams: Promise<{ batch?: string; view?: string }> }) {
  const actor = await requireWorkspaceActor();
  const params = await searchParams;
  if (actor.role === "student") return <StudentZoomSchedule actor={actor} past={params.view === "finished"} />;
  if (actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const batches = await getTeacherBatches(actor);
  const selected = batches?.find(({ id }) => id === params.batch) ?? batches?.[0];
  const view = params.view === "finished" || params.view === "cancelled" ? params.view : "upcoming";
  const available = selected?.classes.filter((item) => item.state === "UPCOMING" || item.state === "LIVE") ?? [];
  const visible = view === "upcoming" ? available : selected?.classes
    .filter((item) => item.state === (view === "finished" ? "FINISHED" : "CANCELLED")).toReversed() ?? [];

  return (
    <section>
      <WorkspaceHeading>Zoom</WorkspaceHeading>
      {!batches ? <p role="alert">Zoom classes are unavailable.</p> : !selected ? (
        <p className={panel}>Create a <Link className="text-primary underline" href="/teaching">batch and class</Link> before adding a Zoom session.</p>
      ) : <>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <form action="/zoom" className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm font-medium">Batch
              <select name="batch" defaultValue={selected.id} className="min-h-11 rounded-lg border border-border bg-card px-3">
                {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
              </select>
            </label>
            <input type="hidden" name="view" value={view} />
            <button className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">View batch</button>
          </form>
          <Link href="/recordings" className="py-2 text-sm font-semibold text-primary underline">Open recording library</Link>
        </div>
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
          <div>
            <nav aria-label="Zoom session views" className="mb-4 flex flex-wrap gap-1 border-b border-border">
              {Object.entries(states).map(([key, label]) => {
                const current = view === key;
                return <Link key={key} href={`/zoom?batch=${selected.id}&view=${key}`} aria-current={current ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold ${current ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-primary"}`}>{label}</Link>;
              })}
            </nav>
            {visible.length ? (
              <ul className="grid gap-3">{visible.map((item) => {
                const meeting = zoomMeetingUrl.safeParse(item.meeting_url);
                const recording = recordingUrl.safeParse(item.recording_url);
                return <li key={item.id} className={panel}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="break-words font-semibold">{item.title}</h2>
                      <p className="text-sm text-muted-foreground">{dateTime.format(new Date(item.starts_at))}</p>
                    </div>
                    <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                      {item.state === "LIVE" ? "In progress" : view === "upcoming" ? meeting.success ? "Link shared" : "Needs Zoom link" : states[view]}
                    </span>
                  </div>
                  {view === "upcoming" && meeting.success && <a href={meeting.data} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center font-medium text-primary underline">Open Zoom meeting</a>}
                  {item.state === "UPCOMING" && <details className="mt-2">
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
                    <details className="mt-3 rounded-lg border border-border p-3">
                      <summary className="cursor-pointer text-sm font-semibold text-primary">{item.recording_url ? "Edit or remove recording" : "Add recording link"}</summary>
                      <ClassResourceForm id={item.id} upcoming={false} url={item.recording_url} title={item.recording_title ?? item.title}
                        description={item.recording_description} expiresOn={item.recording_expires_at ? dateInput.format(new Date(item.recording_expires_at)) : undefined} />
                    </details>
                  </>}
                </li>;
              })}</ul>
            ) : <p className={panel}>No {view} classes for this batch.</p>}
          </div>
          <aside className="grid gap-4" aria-label="Zoom settings">
            <section className={panel}>
              <h2 className="mb-3 text-lg font-semibold">Share a Zoom session</h2>
              <p className="mb-3 text-sm text-muted-foreground">Students with active access in {selected.name} can see the published link.</p>
              {available.length ? <ZoomLinkForm key={selected.id} batchId={selected.id} defaultZoomUrl={selected.defaultZoomUrl}
                classes={available.map((item) => ({ id: item.id, label: `${item.title} · ${dateTime.format(new Date(item.starts_at))}`, url: item.override_url }))} />
                : <Link href="/teaching" className="text-sm font-medium text-primary underline">Plan a class in Batches and classes</Link>}
            </section>
            <details className={panel}>
              <summary className="cursor-pointer font-semibold">Recurring Zoom link</summary>
              <BatchZoomForm batchId={selected.id} url={selected.defaultZoomUrl} />
            </details>
            {selected.defaultLearningExpiry && <details className={panel}>
              <summary className="cursor-pointer font-semibold">Learning access expiry</summary>
              <LearningExtensionForm batchId={selected.id} until={selected.learningAccessUntil} defaultExpiry={selected.defaultLearningExpiry} />
            </details>}
            <Link href="/teaching/attention" className="text-sm font-medium text-primary underline">Attendance alerts</Link>
          </aside>
        </div>
      </>}
    </section>
  );
}
