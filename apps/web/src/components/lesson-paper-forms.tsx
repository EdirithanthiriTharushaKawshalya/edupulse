"use client";

import { useActionState } from "react";
import { Button } from "@edupulse/ui";
import { publishLessonPaperAction, saveLessonPaperAction, savePaperGroupDeadlineAction, savePaperLessonAction } from "@/features/papers/server/actions";

const field = "min-h-11 min-w-0 rounded-lg border border-border bg-card px-3";

export function LessonGroupEditor({ batch, id, title }: { batch: string; id: string; title?: string }) {
  const [state, action, pending] = useActionState(savePaperLessonAction, { message: "" });
  return <form action={action} className="grid gap-2">
    <input name="batch" type="hidden" value={batch} />
    <input name="id" type="hidden" value={id} />
    <label className="grid gap-1 text-sm">Lesson group name
      <input name="title" className={field} defaultValue={title} placeholder="Lesson 1 · Linear equations" maxLength={120} required />
    </label>
    <Button disabled={pending} className="w-fit">{pending ? "Saving…" : title ? "Save lesson name" : "Create lesson group"}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}

export function PaperGroupDeadlineEditor({ group, deadline, hasPublished }: {
  group: string;
  deadline?: string;
  hasPublished: boolean;
}) {
  const [state, action, pending] = useActionState(savePaperGroupDeadlineAction, { message: "" });
  return <form action={action} className="mt-3 grid max-w-md gap-3">
    <input type="hidden" name="group" value={group} />
    <label className="grid gap-1 text-sm font-medium">Submission deadline (Sri Lanka time)
      <input name="deadline" className={field} type="datetime-local" defaultValue={deadline} required />
    </label>
    {hasPublished && <label className="flex items-start gap-2 text-sm">
      <input className="mt-1" type="checkbox" required />Apply this deadline to all papers in the group, including published papers.
    </label>}
    <Button disabled={pending} className="w-fit">{pending ? "Saving..." : "Save group deadline"}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}

export function LessonPaperEditor({ id, lesson, paper }: { id: string; lesson: string; paper?: {
  title: string; instructions: string | null;
} }) {
  const [state, action, pending] = useActionState(saveLessonPaperAction, { message: "" });
  return <form action={action} className="grid gap-3">
    <input name="id" type="hidden" value={id} />
    <input name="lesson" type="hidden" value={lesson} />
    <label className="grid gap-1 text-sm">Paper title
      <input name="title" className={field} defaultValue={paper?.title} placeholder="Lesson 1 paper" maxLength={120} required />
    </label>
    <label className="grid gap-1 text-sm">Student instructions (optional)
      <textarea name="instructions" rows={4} maxLength={8000} defaultValue={paper?.instructions ?? ""} className="rounded-lg border border-border p-2" />
    </label>
    <Button disabled={pending} className="w-fit">{pending ? "Saving…" : "Save draft"}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}

export function PublishLessonPaper({ id }: { id: string }) {
  const [state, action, pending] = useActionState(publishLessonPaperAction, { message: "" });
  return <form action={action} className="mt-4 grid gap-2 border-t border-border pt-3">
    <input name="id" type="hidden" value={id} />
    <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" name="approve" required />
      Show this paper to eligible students in this batch now.</label>
    <Button disabled={pending} className="w-fit">{pending ? "Publishing…" : "Publish paper"}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}
