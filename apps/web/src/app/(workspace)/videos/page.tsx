import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { studentVideoLibrary, teacherVideoLibrary, videoLibraryPageSize, videoLibraryQuery } from "@edupulse/validation";
import { VideoLessonCard } from "@edupulse/ui/components/video-lesson-card";
import { RemoveVideoLesson, VideoLessonEditor } from "@/components/video-lesson-editor";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

function libraryUrl(query: string, page: number) {
  const params = new URLSearchParams({ page: String(page) });
  if (query) params.set("q", query);
  return `/videos?${params}`;
}

export default async function VideosPage({ searchParams }: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "student" && actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const query = videoLibraryQuery.safeParse(await searchParams);
  if (!query.success) redirect("/videos");
  const { q, page } = query.data;
  const result = await createAdminSupabase().rpc("video_library", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_query: q, p_offset: (page - 1) * videoLibraryPageSize,
  });

  const teacher = actor.role === "teacher";
  const teachers = teacher ? teacherVideoLibrary.safeParse(result.data) : null;
  const library = teacher ? teachers : studentVideoLibrary.safeParse(result.data);
  const items = library?.success ? library.data.items : [];
  const batches = teachers?.success ? teachers.data.batches : [];
  const pageItems = items.slice(0, videoLibraryPageSize);

  return (
    <section>
      <WorkspaceHeading>{teacher ? "Video library" : "Video lessons"}</WorkspaceHeading>
      <div className="mb-6 flex flex-wrap items-start gap-4">
        <form action="/videos" className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="video-search">Search video lessons</label>
          <input id="video-search" name="q" defaultValue={q} maxLength={120} placeholder="Search by lesson title"
            className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm" />
          <button className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Search</button>
          {q && <Link href="/videos" className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-primary underline">Clear</Link>}
        </form>
        {!result.error && teacher && batches.length > 0 && (
          <details className="w-full rounded-2xl border border-border bg-card px-5 py-2">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold text-primary">Add a YouTube lesson</summary>
            <div className="max-w-lg pb-4"><VideoLessonEditor id={randomUUID()} batches={batches} /></div>
          </details>
        )}
      </div>
      {result.error || !library?.success ? <p role="alert">{teacher && result.error?.code === "PGRST202"
        ? "Video uploads are not configured for this database. Ask your administrator to apply the video library migration."
        : "The video library is unavailable."}</p>
        : pageItems.length ? (
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{pageItems.map((item) => {
            const lesson = teachers?.success ? teachers.data.items.find((candidate) => candidate.id === item.id) : undefined;
            return <li key={item.id} className="min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm">
              <VideoLessonCard key={item.video_id} title={item.title} videoId={item.video_id} teacher={teacher} />
              {lesson && <>
                <p className="mb-3 text-sm text-muted-foreground">
                  {lesson.published_at ? "Published" : "Draft"} · {lesson.batches.map((batch) => batch.name).join(", ")}
                </p>
                <details className="mb-2 rounded-lg border border-border px-3 py-1">
                  <summary className="cursor-pointer py-2 text-sm font-semibold text-primary">Edit lesson and access</summary>
                  <div className="pb-2"><VideoLessonEditor id={lesson.id} batches={batches} lesson={lesson} /></div>
                </details>
                <RemoveVideoLesson id={lesson.id} />
              </>}
            </li>;
          })}</ul>
        ) : <p className="rounded-2xl border border-border bg-card p-5 text-muted-foreground">
          {q || page > 1 ? "No lessons found." : teacher
            ? batches.length ? "Your library is empty. Add a YouTube lesson to get started." : "Create or join a teaching batch before adding lessons."
            : "Your teacher hasn’t published any video lessons you can access yet."}
        </p>}
      {(page > 1 || items.length > videoLibraryPageSize) && (
        <nav aria-label="Video library pages" className="mt-6 flex items-center gap-5 text-sm">
          {page > 1 && <Link href={libraryUrl(q, page - 1)} className="py-3 font-medium text-primary underline">Previous</Link>}
          <span>Page {page}</span>
          {items.length > videoLibraryPageSize && <Link href={libraryUrl(q, page + 1)} className="py-3 font-medium text-primary underline">Next</Link>}
        </nav>
      )}
    </section>
  );
}
