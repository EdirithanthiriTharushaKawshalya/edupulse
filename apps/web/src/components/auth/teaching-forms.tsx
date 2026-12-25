"use client";

import { useActionState } from "react";
import { Button } from "@edupulse/ui";
import { createBatchAction, scheduleClassAction, saveVideoLessonAction, setBatchZoomAction, setLearningExtensionAction, updateClassResourceAction } from "@/features/batches/server/actions";

const field = "min-h-11 rounded-lg border border-border px-3";

export function CreateBatchForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(createBatchAction, { message: "" });
  return (
    <form action={action} className="grid gap-3">
      <input name="id" type="hidden" value={id} />
      <label className="grid gap-1 text-sm">Batch name<input className={field} name="name" maxLength={120} required /></label>
      <label className="grid gap-1 text-sm">Start date<input className={field} name="startsOn" type="date" required /></label>
      <label className="grid gap-1 text-sm">End date<input className={field} name="endsOn" type="date" required /></label>
      <label className="grid gap-1 text-sm">Language<select className={field} name="medium"><option value="si">Sinhala</option><option value="en">English</option></select></label>
      <label className="grid gap-1 text-sm">Monthly payment day<input className={field} name="dueDay" type="number" min="1" max="31" required /></label>
      <Button type="submit" disabled={pending}>{pending ? "Saving..." : "Create batch"}</Button>
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}

export function ScheduleClassForm({ id, batchId, defaultZoomUrl, existing }: {
  id: string; batchId: string; defaultZoomUrl?: string | null;
  existing?: { title: string; startsLocal: string; overrideUrl?: string | null };
}) {
  const [state, action, pending] = useActionState(scheduleClassAction, { message: "" });
  return (
    <form action={action} className="mt-3 grid gap-3">
      <input name="id" type="hidden" value={id} />
      <input name="batchId" type="hidden" value={batchId} />
      <input name="edit" type="hidden" value={existing ? "true" : "false"} />
      <label className="grid gap-1 text-sm">Class title<input className={field} name="title" defaultValue={existing?.title} maxLength={120} required /></label>
      <label className="grid gap-1 text-sm">Starts in Asia/Colombo<input className={field} type="datetime-local" name="startsAt" defaultValue={existing?.startsLocal} required /></label>
      <label className="grid gap-1 text-sm">{defaultZoomUrl ? "Override Zoom link (optional)" : "Zoom meeting link"}<input className={field} type="url" name="url" defaultValue={existing?.overrideUrl ?? ""} required={!defaultZoomUrl} /></label>
      <Button type="submit" disabled={pending}>{pending ? "Saving..." : existing ? "Save changes" : "Schedule class"}</Button>
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}

export function VideoLessonForm({ id, batchId, lesson }: {
  id: string; batchId: string; lesson?: { title: string; video_id: string; published_at: string | null };
}) {
  const [state, action, pending] = useActionState(saveVideoLessonAction, { message: "" });
  return (
    <form action={action} className="mt-3 grid gap-3">
      <input name="id" type="hidden" value={id} />
      <input name="batchId" type="hidden" value={batchId} />
      <label className="grid gap-1 text-sm">Lesson title<input className={field} name="title" defaultValue={lesson?.title} maxLength={120} required /></label>
      <label className="grid gap-1 text-sm">YouTube link<input className={field} name="video"
        defaultValue={lesson ? `https://www.youtube.com/watch?v=${lesson.video_id}` : undefined} required /></label>
      {lesson && <a href={`https://www.youtube.com/watch?v=${lesson.video_id}`} target="_blank" rel="noreferrer" className="text-sm text-primary underline">Preview on YouTube</a>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="publish" value="yes" disabled={pending}>Publish lesson</Button>
        <Button type="submit" name="publish" value="no" disabled={pending} className="border border-border bg-card text-primary">Save unpublished</Button>
      </div>
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}

export function ClassResourceForm({ id, upcoming, url, title, description, expiresOn }: {
  id: string; upcoming: boolean; url?: string | null; title?: string | null;
  description?: string | null; expiresOn?: string | null;
}) {
  const [state, action, pending] = useActionState(updateClassResourceAction, { message: "" });
  return (
    <form action={action} className="mt-3 grid gap-3">
      <input name="id" type="hidden" value={id} />
      {upcoming ? (
        <Button type="submit" name="operation" value="cancel" disabled={pending}>Confirm class cancellation</Button>
      ) : (
        <>
          <label className="grid gap-1 text-sm">Recording link<input className={field} name="url" type="url" defaultValue={url ?? ""} /></label>
          <label className="grid gap-1 text-sm">Recording title<input className={field} name="title" defaultValue={title ?? ""} maxLength={120} /></label>
          <label className="grid gap-1 text-sm">Description<textarea className="rounded-lg border border-border p-2" name="description" defaultValue={description ?? ""} maxLength={1000} /></label>
          <label className="grid gap-1 text-sm">Expires on (optional)<input className={field} name="expiresOn" type="date" defaultValue={expiresOn ?? ""} /></label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" name="operation" value="save" disabled={pending}>Save recording</Button>
            {url && <Button type="submit" name="operation" value="remove" disabled={pending} formNoValidate className="border border-border bg-card text-primary">Remove recording</Button>}
          </div>
        </>
      )}
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}

export function BatchZoomForm({ batchId, url }: { batchId: string; url?: string | null }) {
  const [state, action, pending] = useActionState(setBatchZoomAction, { message: "" });
  return (
    <form action={action} className="mt-3 grid gap-3">
      <input name="batchId" type="hidden" value={batchId} />
      <label className="grid gap-1 text-sm">Recurring Zoom meeting link
        <input className={field} name="url" type="url" defaultValue={url ?? ""} required />
      </label>
      <Button type="submit" disabled={pending}>Save recurring link</Button>
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}

export function LearningExtensionForm({ batchId, until, defaultExpiry }: {
  batchId: string; until?: string | null; defaultExpiry: string;
}) {
  const [state, action, pending] = useActionState(setLearningExtensionAction, { message: "" });
  return (
    <form action={action} className="mt-3 grid gap-3">
      <input name="batchId" type="hidden" value={batchId} />
      <label className="grid gap-1 text-sm">Extend through (optional)
        <input className={field} name="until" type="date" min={defaultExpiry} defaultValue={until ?? ""} />
      </label>
      <p className="text-sm text-muted-foreground">Leave blank to use the default expiry of {defaultExpiry}.</p>
      <Button type="submit" disabled={pending}>Save learning access</Button>
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}
