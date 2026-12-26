"use client";

import { useActionState } from "react";
import { Button } from "@edupulse/ui";
import { manageVideoLessonAction } from "@/features/learning/server/actions";

type Batch = { id: string; name: string };
type Video = { title: string; video_id: string; published_at: string | null; batches: Batch[] };

export function VideoLessonEditor({ id, batches, lesson }: { id: string; batches: Batch[]; lesson?: Video }) {
  const [state, action, pending] = useActionState(manageVideoLessonAction, { message: "" });
  const selected = new Set(lesson?.batches.map((batch) => batch.id));
  return (
    <form action={action} className="grid gap-4">
      <input name="id" type="hidden" value={id} />
      <label className="grid gap-1.5 text-sm font-medium">Lesson title
        <input className="min-h-11 rounded-lg border border-border bg-card px-3" name="title" maxLength={120} defaultValue={lesson?.title} required />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">YouTube URL
        <input className="min-h-11 rounded-lg border border-border bg-card px-3" name="video" type="url" maxLength={2048}
          placeholder="https://www.youtube.com/watch?v=…" defaultValue={lesson ? `https://www.youtube.com/watch?v=${lesson.video_id}` : undefined} required />
      </label>
      <fieldset className="grid gap-1 rounded-lg border border-border p-3">
        <legend className="px-1.5 text-sm font-medium">Batches that can watch</legend>
        {batches.map((batch) => <label key={batch.id} className="flex min-h-10 items-center gap-3 text-sm">
          <input className="size-4 accent-primary" type="checkbox" name="batches" value={batch.id}
            defaultChecked={lesson ? selected.has(batch.id) : batches.length === 1} />
          {batch.name}
        </label>)}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="operation" value="publish" disabled={pending}>{lesson?.published_at ? "Save published lesson" : "Publish lesson"}</Button>
        <Button type="submit" name="operation" value="draft" disabled={pending} className="border border-border bg-card text-primary">
          {lesson?.published_at ? "Unpublish and save draft" : "Save draft"}
        </Button>
      </div>
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}

export function RemoveVideoLesson({ id }: { id: string }) {
  const [state, action, pending] = useActionState(manageVideoLessonAction, { message: "" });
  return (
    <details className="rounded-lg border border-border px-3 py-1">
      <summary className="cursor-pointer py-2 text-sm font-semibold text-destructive">Remove lesson</summary>
      <form action={action} className="grid gap-2 pb-2">
        <input name="id" type="hidden" value={id} />
        <p className="text-sm text-muted-foreground">This removes the lesson from EduPulse. The original video stays on YouTube.</p>
        <Button name="operation" value="remove" type="submit" disabled={pending} className="w-fit bg-destructive">Confirm removal</Button>
        {state.message && <p role="status" className="text-sm">{state.message}</p>}
      </form>
    </details>
  );
}
