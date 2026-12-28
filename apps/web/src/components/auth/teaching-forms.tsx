"use client";



import { useActionState, useState } from "react";

import { Button } from "@edupulse/ui";

import { addZoomSessionAction, createBatchAction, scheduleClassAction, publishZoomLinkAction, setBatchZoomAction, setLearningExtensionAction, updateClassResourceAction } from "@/features/batches/server/actions";





const field = "min-h-11 rounded-lg border border-border px-3";



export function CreateBatchForm({ id, existing }: { id: string; existing?: {

  name: string; startsOn: string; endsOn: string; medium: "si" | "en"; dueDay?: number; grade?: number | null;

} }) {

  const [state, action, pending] = useActionState(createBatchAction, { message: "" });

  return (

    <form action={action} className="grid gap-3">

      <input name="id" type="hidden" value={id} />

      <input name="edit" type="hidden" value={existing ? "true" : "false"} />

      <label className="grid gap-1 text-sm">Batch name<input className={field} name="name" defaultValue={existing?.name} maxLength={120} required /></label>

      <label className="grid gap-1 text-sm">Start date<input className={field} name="startsOn" defaultValue={existing?.startsOn} type="date" required /></label>

      <label className="grid gap-1 text-sm">End date<input className={field} name="endsOn" defaultValue={existing?.endsOn} type="date" required /></label>

      <label className="grid gap-1 text-sm">Grade<input className={field} name="grade" type="number" min="1" max="13" defaultValue={existing?.grade ?? ""} /></label>
      <label className="grid gap-1 text-sm">Language<select className={field} name="medium" defaultValue={existing?.medium ?? "si"}><option value="si">Sinhala</option><option value="en">English</option></select></label>

      <label className="grid gap-1 text-sm">Monthly payment day<input className={field} name="dueDay" defaultValue={existing?.dueDay} type="number" min="1" max="31" required /></label>

      <Button type="submit" disabled={pending}>{pending ? "Saving..." : existing ? "Save batch details" : "Create batch"}</Button>

      {state.message && <p role="status" className="text-sm">{state.message}</p>}

    </form>

  );

}



export function ScheduleClassForm({ id, batchId, existing }: {

  id: string; batchId: string;

  existing?: { title: string; startsLocal: string };

}) {

  const [state, action, pending] = useActionState(scheduleClassAction, { message: "" });

  return (

    <form action={action} className="mt-3 grid gap-3">

      <input name="id" type="hidden" value={id} />

      <input name="batchId" type="hidden" value={batchId} />

      <input name="edit" type="hidden" value={existing ? "true" : "false"} />

      <label className="grid gap-1 text-sm">Class title<input className={field} name="title" defaultValue={existing?.title} maxLength={120} required /></label>

      <label className="grid gap-1 text-sm">Starts in Asia/Colombo<input className={field} type="datetime-local" name="startsAt" defaultValue={existing?.startsLocal} required /></label>

      <Button type="submit" disabled={pending}>{pending ? "Saving..." : existing ? "Save class details" : "Add class"}</Button>

      {state.message && <p role="status" className="text-sm">{state.message}</p>}

    </form>

  );

}



export function ClassResourceForm({ id, upcoming, url, title, description, expiresOn, returnToLibrary = false }: {

  id: string; upcoming: boolean; url?: string | null; title?: string | null;

  description?: string | null; expiresOn?: string | null; returnToLibrary?: boolean;

}) {

  const [state, action, pending] = useActionState(updateClassResourceAction, { message: "" });

  return (

    <form action={action} className="mt-3 grid gap-3">

      <input name="id" type="hidden" value={id} />

      {returnToLibrary && <input name="returnToLibrary" type="hidden" value="true" />}

      {upcoming ? (

        <Button type="submit" name="operation" value="cancel" disabled={pending} className="web-action" data-tone="danger">Confirm class cancellation</Button>

      ) : (

        <>

          <label className="grid gap-1 text-sm">Zoom recording link

            <input className={field} name="url" type="url" defaultValue={url ?? ""} required />

          </label>

          <label className="grid gap-1 text-sm">Recording title<input className={field} name="title" defaultValue={title ?? ""} maxLength={120} /></label>

          <label className="grid gap-1 text-sm">Description<textarea className="rounded-lg border border-border p-2" name="description" defaultValue={description ?? ""} maxLength={1000} /></label>

          <label className="grid gap-1 text-sm">Expires on (optional)<input className={field} name="expiresOn" type="date" defaultValue={expiresOn ?? ""} /></label>

          <div className="flex flex-wrap gap-2">

            <Button type="submit" name="operation" value="save" disabled={pending} className="web-action" data-tone="positive">Save recording</Button>

            {url && <Button type="submit" name="operation" value="remove" disabled={pending} formNoValidate className="web-action" data-tone="danger">Remove recording</Button>}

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



export function ZoomLinkForm({ batchId, defaultZoomUrl, classes }: {

  batchId: string;

  defaultZoomUrl?: string | null;

  classes: { id: string; label: string; url?: string | null }[];

}) {

  const [state, action, pending] = useActionState(publishZoomLinkAction, { message: "" });

  const [classId, setClassId] = useState("");

  const selected = classes.find((item) => item.id === classId);

  return (

    <form action={action} className="grid gap-3">

      <input name="batchId" type="hidden" value={batchId} />

      <label className="grid gap-1 text-sm">Class

        <select className={field} name="id" value={classId} onChange={(event) => setClassId(event.target.value)} required>

          <option value="">Select a class</option>

          {classes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}

        </select>

      </label>

      <label className="grid gap-1 text-sm">Zoom meeting link

        <input key={classId} className={field} name="url" type="url" defaultValue={selected?.url ?? ""}

          placeholder="https://zoom.us/j/…" required={!defaultZoomUrl} />

      </label>

      {defaultZoomUrl && <p className="text-sm text-muted-foreground">Leave the link blank to use this batch’s recurring link.</p>}

      <Button type="submit" disabled={pending || !selected}>{pending ? "Sharing..." : "Share with batch"}</Button>

      {state.message && <p role="status" className="text-sm">{state.message}</p>}

    </form>

  );

}


export function AddZoomSessionForm({ id, batches, selected, startsAt }: {
  id: string; batches: { id: string; name: string }[]; selected: string; startsAt: string;
}) {
  const [state, action, pending] = useActionState(addZoomSessionAction, { message: "" });
  return <form action={action} className="grid gap-3">
    <input type="hidden" name="id" value={id} />
    <label className="grid gap-1 text-sm">Batch<select name="batch" defaultValue={selected} className={field} required>
      {batches.map((batch) => <option value={batch.id} key={batch.id}>{batch.name}</option>)}
    </select></label>
    <label className="grid gap-1 text-sm">Session title<input name="title" className={field} maxLength={120} required /></label>
    <label className="grid gap-1 text-sm">Start date and time (Sri Lanka)
      <input name="startsAt" type="datetime-local" className={field} defaultValue={startsAt} required />
    </label>
    <label className="grid gap-1 text-sm">Zoom meeting link<input type="url" name="url" className={field} required /></label>
    <Button type="submit" disabled={pending} className="web-action" data-tone="positive">{pending ? "Sharing..." : "Share Zoom session"}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}
