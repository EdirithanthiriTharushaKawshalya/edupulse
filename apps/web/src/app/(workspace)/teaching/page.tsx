import { randomUUID } from "node:crypto";
import Link from "next/link";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminSupabase } from "@/lib/supabase/server";
import { BatchZoomForm, ClassResourceForm, CreateBatchForm, LearningExtensionForm, ScheduleClassForm, VideoLessonForm } from "@/components/auth/teaching-forms";

const batchList = z.array(z.object({
  id: z.uuid(), name: z.string(), startsOn: z.iso.date(), endsOn: z.iso.date(), medium: z.enum(["en", "si"]),
  students: z.number().int(), defaultZoomUrl: z.string().nullish(),
  learningAccessUntil: z.iso.date().nullish(), defaultLearningExpiry: z.iso.date().optional(),
  classes: z.array(z.object({
    id: z.uuid(), title: z.string(), starts_at: z.iso.datetime({ offset: true }),
    state: z.enum(["CANCELLED", "UPCOMING", "LIVE", "FINISHED"]).default("UPCOMING"), recording_url: z.string().nullish(),
    recording_title: z.string().nullish(), recording_description: z.string().nullish(),
    recording_expires_at: z.string().nullish(), override_url: z.string().nullish(),
  })),
  lessons: z.array(z.object({ id: z.uuid(), title: z.string(), video_id: z.string(), published_at: z.string().nullable() })).default([]),
}));
const dateTime = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

const localTime = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo",
});

export default async function Teaching() {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const result = await createAdminSupabase().rpc("list_teacher_batches", { p_user_id: actor.id, p_session_id: actor.sessionId });
  const batches = batchList.safeParse(result.data);
  return <section>
      <WorkspaceHeading>Batches and classes</WorkspaceHeading>
    <Link href="/teaching/attention" className="mb-5 inline-flex min-h-11 items-center font-medium text-primary underline">Attendance alerts</Link>
    {result.error || !batches.success ? <p role="alert">The batch list is unavailable.</p> : (
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="grid gap-4" aria-label="Assigned batches">
          {!batches.data.length && <p>You have no assigned batches yet.</p>}
          {batches.data.map((batch) => <section key={batch.id} className="rounded-lg border border-border bg-card p-5">
            <h2 className="text-xl font-semibold">{batch.name}</h2>
            <p className="text-sm text-muted-foreground">{batch.students} active students · {batch.medium === "si" ? "Sinhala" : "English"}</p>
            <p className="mt-1 text-sm">{batch.startsOn} to {batch.endsOn}</p>
            <h3 className="mt-5 font-semibold">Zoom classes</h3>
            <details className="mt-2">
              <summary className="cursor-pointer text-sm font-medium text-primary">Recurring Zoom link</summary>
              <BatchZoomForm batchId={batch.id} url={batch.defaultZoomUrl} />
            </details>
            {batch.classes.length ? <ul className="my-2 grid gap-3 text-sm">{batch.classes.map((item) => {
              const starts = Date.parse(item.starts_at);
              const upcoming = item.state === "UPCOMING";
              const live = item.state === "LIVE";
              return <li key={item.id} className="rounded-lg border border-border p-3">
                <p className="font-medium">{item.title}</p>
                <p className="text-muted-foreground">{dateTime.format(new Date(starts))} · {item.state === "CANCELLED" ? "Cancelled" : upcoming ? "Upcoming" : live ? "In progress" : "Finished"}</p>
                {upcoming && <details className="mt-2">
                  <summary className="cursor-pointer font-medium text-primary">Edit class</summary>
                  <ScheduleClassForm id={item.id} batchId={batch.id} defaultZoomUrl={batch.defaultZoomUrl}
                    existing={{ title: item.title, overrideUrl: item.override_url,
                      startsLocal: localTime.format(new Date(starts)).replace(" ", "T") }} />
                </details>}
                {item.state === "FINISHED" && <Link href={`/teaching/attendance/${item.id}`} className="mt-2 inline-block font-medium text-primary underline">Record attendance</Link>}
                {item.state !== "CANCELLED" && !live && <details className="mt-2">
                  <summary className="cursor-pointer font-medium text-primary">{upcoming ? "Cancel class" : "Manage recording"}</summary>
                  <ClassResourceForm id={item.id} upcoming={upcoming} url={item.recording_url} title={item.recording_title}
                    description={item.recording_description} expiresOn={item.recording_expires_at
                      ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date(item.recording_expires_at)) : undefined} />
                </details>}
              </li>;
            })}</ul> : <p className="mt-1 text-sm text-muted-foreground">No classes scheduled.</p>}
            <details className="mt-4"><summary className="cursor-pointer font-medium text-primary">Schedule a Zoom class</summary>
              <ScheduleClassForm key={randomUUID()} id={randomUUID()} batchId={batch.id} defaultZoomUrl={batch.defaultZoomUrl} /></details>
            <h3 className="mt-6 font-semibold">Video lessons</h3>
            {batch.defaultLearningExpiry && <details className="mt-2">
              <summary className="cursor-pointer text-sm font-medium text-primary">Learning access expiry</summary>
              <LearningExtensionForm batchId={batch.id} until={batch.learningAccessUntil} defaultExpiry={batch.defaultLearningExpiry} />
            </details>}
            {batch.lessons.map((lesson) => <details key={lesson.id} className="mt-2 rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-sm font-medium">{lesson.title} · {lesson.published_at ? "Published" : "Unpublished"}</summary>
              <VideoLessonForm id={lesson.id} batchId={batch.id} lesson={lesson} />
            </details>)}
            <details className="mt-2">
              <summary className="cursor-pointer text-sm font-medium text-primary">Add a YouTube lesson</summary>
              <VideoLessonForm key={batch.id} id={randomUUID()} batchId={batch.id} />
            </details>
          </section>)}
        </section>
        <section className="rounded-lg border border-border bg-card p-5">
          <h2 className="mb-4 text-xl font-semibold">Create a batch</h2>
          <CreateBatchForm key={randomUUID()} id={randomUUID()} />
        </section>
      </div>
    )}
  </section>;
}
