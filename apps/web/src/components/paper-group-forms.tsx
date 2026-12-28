"use client";

import { useActionState } from "react";
import { Button } from "@edupulse/ui";
import { assignPaperGroupAction, createPaperGroupAction, releasePaperGroupAction } from "@/features/papers/server/actions";

const field = "min-h-11 rounded-lg border border-border bg-card px-3";

export function CreatePaperGroup({ id, paper, batches, selected }: {
  id: string; paper: string; batches: { id: string; name: string }[]; selected?: string;
}) {
  const [state, action, pending] = useActionState(createPaperGroupAction, { message: "" });
  return <form action={action} className="grid max-w-lg gap-3">
    <input type="hidden" name="id" value={id} /><input type="hidden" name="paper" value={paper} />
    <label className="grid gap-1 text-sm">Batch
      <select name="batch" className={field} defaultValue={selected ?? ""} required>
        <option value="" disabled>Select batch</option>
        {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
      </select>
    </label>
    <label className="grid gap-1 text-sm">Group name
      <input name="title" className={field} placeholder="Tutorial 1 or First Term Test" maxLength={120} required />
    </label>
    <label className="grid gap-1 text-sm">Group submission deadline (Sri Lanka time)
      <input name="deadline" className={field} type="datetime-local" required />
    </label>
    <label className="grid gap-1 text-sm">Instructions (optional)
      <textarea name="instructions" className="rounded-lg border border-border p-2" rows={3} maxLength={8000} />
    </label>
    <Button type="submit" className="w-fit" disabled={pending}>{pending ? "Creating..." : "Create group"}</Button>
    <p className="text-sm text-muted-foreground">All papers use this deadline. Uploads close when it passes. Eligible students can submit a PDF as soon as the group is created.</p>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}

export function AssignGroupScripts({ lesson, candidates, markers }: {
  lesson: string;
  candidates: { id: string; title: string; student: string | null }[];
  markers: { id: string; email: string | null }[];
}) {
  const [state, action, pending] = useActionState(assignPaperGroupAction, { message: "" });
  return <form action={action} className="mt-3 grid gap-3">
    <input type="hidden" name="lesson" value={lesson} />
    <label className="grid gap-1 text-sm">Marker
      <select name="marker" className={field} defaultValue="" required>
        <option value="" disabled>Choose a marker</option>
        {markers.map((marker) => <option key={marker.id} value={marker.id}>{marker.email ?? "Marker account"}</option>)}
      </select>
    </label>
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">Verified scripts to assign</legend>
      {candidates.map((script) => <div key={script.id} className="flex flex-wrap items-center gap-3 text-sm">
        <label><input type="checkbox" name="submission" value={script.id} defaultChecked /> {script.student ?? "Student account"} / {script.title}</label>
        <a className="font-medium text-primary underline" href={`/papers/pdf/${script.id}`}>Download PDF</a>
      </div>)}
    </fieldset>
    <label className="flex gap-2 text-sm"><input type="checkbox" name="reviewed" required />
      I checked that the selected PDFs contain no identifying information.
    </label>
    <Button type="submit" disabled={pending} className="w-fit">Assign selected scripts</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}

export function ReleaseGroup({ lesson, count, mode = "complete" }: { lesson: string; count: number; mode?: "complete" | "ready" }) {
  const [state, action, pending] = useActionState(releasePaperGroupAction, { message: "" });
  return <form action={action} className="mt-3 grid gap-2">
    <input type="hidden" name="lesson" value={lesson} />
    <input type="hidden" name="mode" value={mode} />
    <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" name="approve" required />
      I approve releasing these results to the students who submitted the papers.</label>
    <Button type="submit" disabled={pending} className="web-action w-fit" data-tone="positive">
      {pending ? "Releasing..." : `Release all ${count} ${mode === "ready" ? "ready " : ""}${count === 1 ? "result" : "results"}`}
    </Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}
