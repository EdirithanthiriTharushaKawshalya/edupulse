import { FilterBar, FilterSearch, FilterTabs, EmptyState } from "@edupulse/ui";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { driveLesson, studentVideoLibrary, teacherVideoLibrary, videoLibraryPageSize, videoLibraryQuery } from "@edupulse/validation";
import { VideoLessonCard } from "@edupulse/ui/components/video-lesson-card";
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

export default async function VideosPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; view?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "student" && actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const params = await searchParams;
  const query = videoLibraryQuery.safeParse(params);
  if (!query.success) redirect("/videos");
  const { q, page } = query.data;
  const teacher = actor.role === "teacher";
  const publicView = params.view === "public";
  const db = createAdminSupabase();
  const args = { p_user_id: actor.id, p_session_id: actor.sessionId, p_query: q, p_offset: (page-1)*videoLibraryPageSize };
  const [result, batches] = await Promise.all([
    publicView ? db.rpc("video_library", args) : db.rpc("drive_lesson_library", args),
    teacher && !publicView ? getTeacherBatches(actor) : null,
  ]);
  const parsed = rows.safeParse(publicView ? [] : result.data);
  const teacherVideos = teacher && publicView ? teacherVideoLibrary.safeParse(result.data) : null;
  const studentVideos = !teacher && publicView ? studentVideoLibrary.safeParse(result.data) : null;
  const items = parsed.success ? parsed.data : [];
  const youtubeItems = teacherVideos?.success ? teacherVideos.data.items
    : studentVideos?.success ? studentVideos.data.items : [];
  const pageItems = publicView ? youtubeItems : items;
  const groups = new Map<string, typeof items>();
  for (const item of items.slice(0,videoLibraryPageSize)) {
    const group = groups.get(item.billing_month) ?? [];
    group.push(item);
    groups.set(item.billing_month, group);
  }
  const href = (showPublic: boolean, value = 1) => {
    const filters = new URLSearchParams();
    if (showPublic) filters.set("view", "public");
    if (q) filters.set("q", q);
    if (value > 1) filters.set("page", String(value));
    return filters.size ? `/videos?${filters}` : "/videos";
  };
  return <section>
    <WorkspaceHeading>Video library</WorkspaceHeading>
    <FilterTabs aria-label="Video library views" className="mb-5">
      <Link href={href(false)} aria-current={!publicView ? "page" : undefined}>Video lessons</Link>
      <Link href={href(true)} aria-current={publicView ? "page" : undefined}>Public videos</Link>
    </FilterTabs>
    {teacherVideos?.success && teacherVideos.data.batches.length > 0 && <details className={`${panel} mb-4`}>
      <summary className="cursor-pointer font-semibold">Add a YouTube video</summary>
      <div className="mt-4 max-w-lg"><VideoLessonEditor id={randomUUID()} batches={teacherVideos.data.batches} /></div>
    </details>}
    {teacher && !!batches?.length && <details className={`${panel} mb-4`}>
      <summary className="cursor-pointer font-semibold text-emerald-800">Add a video lesson</summary>
      <div className="mt-4 max-w-lg"><DriveLessonForm id={randomUUID()} batches={batches} /></div>
    </details>}
    <FilterBar action="/videos" role="search" aria-label="Video library" submitLabel="Search" className="mb-5">
      {publicView && <input type="hidden" name="view" value="public" />}
      <FilterSearch label="Lesson title" placeholder="Search by lesson title" maxLength={120} defaultValue={q} />
    </FilterBar>
    {publicView ? result.error || !(teacherVideos?.success || studentVideos?.success)
      ? <p role="alert">Public videos are unavailable.</p>
      : !youtubeItems.length ? <EmptyState>No public videos are available for this view.</EmptyState>
      : <ul className="mb-6 grid gap-3 md:grid-cols-2">
        {teacherVideos?.success ? teacherVideos.data.items.slice(0, videoLibraryPageSize).map((item) => <li key={item.id} className={panel}>
          <h2 className="font-semibold">{item.title}</h2>
          <p className="text-sm text-muted-foreground">{item.published_at ? "Published" : "Draft"}</p>
          <details className="my-3">
            <summary className="cursor-pointer text-sm font-medium text-primary">Edit video</summary>
            <div className="mt-3"><VideoLessonEditor id={item.id} batches={teacherVideos.data.batches} lesson={item} /></div>
          </details>
          <RemoveVideoLesson id={item.id} />
        </li>) : youtubeItems.slice(0, videoLibraryPageSize).map((item) => <li key={item.id}>
          <VideoLessonCard key={item.video_id} title={item.title} videoId={item.video_id} />
        </li>)}
      </ul>
      : result.error || !parsed.success ? <p role="alert">The video library is unavailable.</p>
      : !items.length ? <EmptyState>No video lessons are available for this view.</EmptyState>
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
    {(page > 1 || pageItems.length > videoLibraryPageSize) && <nav aria-label="Video pages" className="flex gap-4">
      {page > 1 && <Link href={href(publicView, page-1)}>Previous</Link>}
      {page < 10000 && pageItems.length > videoLibraryPageSize && <Link href={href(publicView, page+1)}>Next</Link>}
    </nav>}
  </section>;
}
