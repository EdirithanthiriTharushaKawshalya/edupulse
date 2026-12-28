import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { driveLesson, teacherVideoLibrary, videoLibraryPageSize, videoLibraryQuery } from "@edupulse/validation";
import { DriveRecordingPlayer } from "@edupulse/ui/components/drive-recording-player";
import { RemoveVideoLesson, VideoLessonEditor } from "@/components/video-lesson-editor";
import { DriveLessonForm } from "@/components/drive-lesson-form";
import { WorkspaceHeading } from "@/components/workspace";
import { getTeacherBatches } from "@/features/batches/server/teacher-batches";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const rows = z.array(driveLesson.extend({ batch: z.string(), batch_id: z.uuid() }));
const month = new Intl.DateTimeFormat("en-LK", { month: "long", year: "numeric", timeZone: "UTC" });
const panel = "rounded-xl border border-border bg-card p-4";

export default async function VideosPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "student" && actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const query = videoLibraryQuery.safeParse(await searchParams);
  if (!query.success) redirect("/videos");
  const { q, page } = query.data;
  const teacher = actor.role === "teacher";
  const db = createAdminSupabase();
  const args = { p_user_id: actor.id, p_session_id: actor.sessionId, p_query: q, p_offset: (page-1)*videoLibraryPageSize };
  const [result, batches, previous] = await Promise.all([
    db.rpc("drive_lesson_library", args),
    teacher ? getTeacherBatches(actor) : null,
    teacher ? db.rpc("video_library", args) : null,
  ]);
  const parsed = rows.safeParse(result.data);
  const legacy = teacherVideoLibrary.safeParse(previous?.data);
  const items = parsed.success ? parsed.data : [];
  const groups = new Map<string, typeof items>();
  for (const item of items.slice(0,videoLibraryPageSize)) {
    const group = groups.get(item.billing_month) ?? [];
    group.push(item);
    groups.set(item.billing_month, group);
  }
  const href = (value: number) => `/videos?${new URLSearchParams({ q, page: String(value) })}`;
  return <section>
    <WorkspaceHeading>Video library</WorkspaceHeading>
    {teacher && !!batches?.length && <details className={`${panel} mb-4`}>
      <summary className="cursor-pointer font-semibold text-emerald-800">Add a video lesson</summary>
      <div className="mt-4 max-w-lg"><DriveLessonForm id={randomUUID()} batches={batches} /></div>
    </details>}
    <form action="/videos" className="mb-5 flex flex-wrap gap-2">
      <input aria-label="Lesson title" placeholder="Search by lesson title" name="q" maxLength={120}
        defaultValue={q} className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm" />
      <button className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Search</button>
    </form>
    {result.error || !parsed.success ? <p role="alert">The video library is unavailable.</p>
      : !items.length ? <p className={panel}>No video lessons are available for this view.</p>
      : Array.from(groups, ([key, group]) => <section key={key} className="mb-6">
        <h2 className="mb-2 text-lg font-semibold">{month.format(new Date(key))}</h2>
        <ul className="grid gap-3 md:grid-cols-2">{group.map((item) => <li key={item.id} className={panel}>
          <h3 className="font-semibold">{item.title}</h3>
          <p className="text-sm text-muted-foreground">{item.batch}</p>
          {teacher ? <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-primary">Manage lesson</summary>
            <div className="mt-3"><DriveLessonForm id={item.id} batches={batches ?? []} lesson={item} /></div>
          </details> : <DriveRecordingPlayer url={item.url} title={item.title} />}
        </li>)}</ul>
      </section>)}
    {teacher && legacy.success && legacy.data.items.length > 0 && <details className={`${panel} mt-5`}>
      <summary className="cursor-pointer font-semibold">Previously added YouTube lessons</summary>
      <ul className="mt-3 grid gap-3">{legacy.data.items.slice(0,videoLibraryPageSize).map((item) => <li key={item.id} className={panel}>
        <h2 className="font-medium">{item.title}</h2>
        <details><summary className="cursor-pointer text-sm text-primary">Edit lesson</summary>
          <VideoLessonEditor id={item.id} batches={legacy.data.batches} lesson={item} />
        </details>
        <RemoveVideoLesson id={item.id} />
      </li>)}</ul>
    </details>}
    {(page > 1 || items.length > videoLibraryPageSize || (legacy.success && legacy.data.items.length > videoLibraryPageSize)) && <nav aria-label="Video pages" className="flex gap-4">
      {page > 1 && <Link href={href(page-1)}>Previous</Link>}
      {(items.length > videoLibraryPageSize || (legacy.success && legacy.data.items.length > videoLibraryPageSize)) && <Link href={href(page+1)}>Next</Link>}
    </nav>}
  </section>;
}
