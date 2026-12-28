import { ActionDialog } from "@/components/action-dialog";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { zoomRecordingUrl, videoLibraryPageSize, videoLibraryQuery } from "@edupulse/validation";
import { ClassResourceForm } from "@/components/auth/teaching-forms";
import { getTeacherBatches } from "@/features/batches/server/teacher-batches";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const timestamp = z.iso.datetime({ offset: true });
const rows = z.array(z.object({
  id: z.uuid(), class_title: z.string(), batch: z.string(), title: z.string(),
  description: z.string().nullable(), url: z.string().nullable(), starts_at: timestamp,
  expires_at: timestamp.nullable(), expired: z.boolean(), installment: z.number().int().nullable(),
}));
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" });
const dateInput = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Colombo" });

function libraryUrl(missing: boolean, q = "", page = 1, batch = "") {
  const params = new URLSearchParams();
  if (missing) params.set("view", "missing");
  if (batch) params.set("batch", batch);
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  return params.size ? `/recordings?${params}` : "/recordings";
}

export default async function RecordingsPage({ searchParams }: {
  searchParams: Promise<{ q?: string; page?: string; view?: string; updated?: string; batch?: string; class?: string }>;
}) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher" && actor.role !== "student") redirect(`/dashboard/${actor.role}`);
  const params = await searchParams;
  const query = videoLibraryQuery.safeParse(params);
  if (!query.success) redirect("/recordings");
  const { q, page } = query.data;
  const teacher = actor.role === "teacher";
  const missing = teacher && params.view === "missing";
  const batch = teacher ? z.uuid().safeParse(params.batch).data ?? "" : "";
  const selectedClass = teacher ? z.uuid().safeParse(params.class).data ?? null : null;
  const [response, batches] = await Promise.all([createAdminSupabase().rpc("zoom_recording_library", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_query: q,
    p_offset: (page - 1) * videoLibraryPageSize, p_missing: missing, p_batch: batch || null, p_class: selectedClass,
  }), teacher ? getTeacherBatches(actor) : null]);
  const recordings = rows.safeParse(response.data);
  const visible = recordings.success ? recordings.data.slice(0, videoLibraryPageSize)
    .filter((item) => teacher || zoomRecordingUrl.safeParse(item.url).success) : [];

  return (
    <section>
      <WorkspaceHeading>Class recordings</WorkspaceHeading>
      {teacher && <nav aria-label="Recording views" className="web-switcher mb-5">
        {[{ label: "Saved recordings", missing: false }, { label: "Add a recording", missing: true }].map((item) => (
          <Link key={item.label} href={libraryUrl(item.missing, "", 1, batch)} aria-current={item.missing === missing ? "page" : undefined}
            className="web-action">
            {item.label}
          </Link>
        ))}
      </nav>}
      {teacher && (params.updated === "saved" || params.updated === "removed") && (
        <p role="status" className="web-status mb-4" data-tone={params.updated === "saved" ? "positive" : "neutral"}>
          {params.updated === "saved" ? "Recording saved. It’s listed in Saved recordings." : "Recording removed from EduPulse."}
        </p>
      )}
      {missing && <p className="mb-4 text-sm text-muted-foreground">Choose a finished Zoom session and paste its recording share link. For private playback, restrict the recording to the intended viewers in Zoom.</p>}
      <form action="/recordings" className="mb-5 flex flex-wrap gap-2">
        {missing && <input type="hidden" name="view" value="missing" />}
        {teacher && <select aria-label="Batch" name="batch" defaultValue={batch}
          className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm">
          <option value="">All batches</option>
          {batches?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>}
        <label htmlFor="recording-query" className="sr-only">Search class recordings</label>
        <input id="recording-query" name="q" maxLength={120} defaultValue={q} placeholder="Search by class, recording or batch"
          className="min-h-11 w-full max-w-sm rounded-lg border border-border bg-card px-3 text-sm sm:w-auto sm:flex-1" />
        <button className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Search</button>
        {q && <Link href={libraryUrl(missing)} className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-primary underline">Clear</Link>}
      </form>
      {response.error || !recordings.success ? (
        <p role="alert">{teacher && response.error?.code === "PGRST202"
          ? "The class recording library database update has not been installed."
          : "Class recordings are unavailable. Try again later."}</p>
      ) : visible.length ? (
        <ul className="grid gap-4 xl:grid-cols-2">{visible.map((item) => {
          const url = zoomRecordingUrl.safeParse(item.url);
          return <li key={item.id} className="min-w-0 rounded-2xl border border-border bg-card p-5 shadow-sm">
            <p className="text-sm text-muted-foreground">{item.batch} · {date.format(new Date(item.starts_at))}</p>
            <h2 className="mt-1 break-words text-lg font-semibold">{item.title}</h2>
            {item.class_title !== item.title && <p className="text-sm text-muted-foreground">{item.class_title}</p>}
            {item.description && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.description}</p>}
            {teacher && item.url && <p className="web-status mt-2" data-tone={item.expired ? "warning" : "positive"}>
              {item.expired ? "Expired for students" : item.expires_at ? `Available through ${date.format(new Date(item.expires_at))}` : "No recording-specific expiry"}
            </p>}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {url.success ? (
                <a href={url.data} target="_blank" rel="noreferrer"
                  className="web-action" data-tone="positive">
                  {teacher ? "Open recording" : "Watch recording"} <ArrowUpRight size={16} aria-hidden />
                </a>
              ) : teacher && item.url ? <p className="mt-2 text-sm text-destructive">Add a Zoom recording share link to make this class recording available.</p> : null}
              {teacher && (
                <ActionDialog label={item.url ? "Edit recording" : "Add recording link"} title={item.url ? "Edit or remove recording" : "Add recording link"}
                  icon={item.url ? "edit" : "add"} tone={item.url ? "neutral" : "positive"}>
                  <ClassResourceForm id={item.id} upcoming={false} url={item.url} returnToLibrary
                    title={item.title} description={item.description}
                    expiresOn={item.expires_at ? dateInput.format(new Date(item.expires_at)) : undefined} />
                </ActionDialog>
              )}
            </div>
          </li>;
        })}</ul>
      ) : <p className="rounded-2xl border border-border bg-card p-5 text-muted-foreground">
        {q ? "No matches for this search." : missing ? "No finished classes are waiting for a recording."
          : teacher ? "No recordings saved yet. Open Add a recording to link one to a finished class."
            : "No class recordings are available for your batches yet."}
      </p>}
      {recordings.success && (page > 1 || recordings.data.length > videoLibraryPageSize) && (
        <nav aria-label="Recording pages" className="mt-6 flex items-center gap-5 text-sm">
          {page > 1 && <Link className="py-3 font-medium text-primary underline" href={libraryUrl(missing, q, page - 1, batch)}>Previous</Link>}
          <span>Page {page}</span>
          {recordings.data.length > videoLibraryPageSize && <Link className="py-3 font-medium text-primary underline" href={libraryUrl(missing, q, page + 1, batch)}>Next</Link>}
        </nav>
      )}
    </section>
  );
}
