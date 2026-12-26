"use client";

import { useActionState, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@edupulse/ui";
import { uploadQuarantinedPdf } from "@edupulse/api-client";
import { validatePdfEnvelope } from "@edupulse/validation";
import { assignPaperAction, submitMarkerTotalAction, prepareMarkedPdf, releasePaperAction, verifyStudentPdfAction } from "@/features/papers/server/actions";

const field = "min-h-11 min-w-0 rounded-lg border border-border px-3";

export function VerifyStudentPdf({ asset, paper }: { asset: string; paper?: string }) {
  const [state, action, pending] = useActionState(verifyStudentPdfAction, { message: "" });
  return <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
    <input type="hidden" name="asset" value={asset} />
    {paper && <><input type="hidden" name="kind" value="marked" /><input type="hidden" name="paper" value={paper} /></>}
    <Button type="submit" disabled={pending}>{pending ? "Scanning PDF…" : "Scan and verify PDF"}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}

export function AssignPaper({ submission, markers, currentMarker, lesson }: {
  submission: string; markers: { id: string; email: string | null }[]; currentMarker: string | null; lesson?: string | null;
}) {
  const [state, action, pending] = useActionState(assignPaperAction, { message: "" });
  return <form action={action} className="mt-3 grid gap-3">
    <input type="hidden" name="submission" value={submission} />
    {lesson && <input type="hidden" name="lesson" value={lesson} />}
    <label className="grid gap-1 text-sm">Marker
      <select name="marker" defaultValue={currentMarker ?? ""} className={field} required>
        <option value="" disabled>Choose a marker</option>
        {markers.filter((marker) => !currentMarker || marker.id === currentMarker)
          .map((marker) => <option key={marker.id} value={marker.id}>{marker.email ?? "Marker account"}</option>)}
      </select>
    </label>
    <label className="flex items-start gap-2 text-sm">
      <input className="mt-1" type="checkbox" required name="reviewed" />
      I reviewed the PDF and it contains no identifying information.
    </label>
    <Button type="submit" disabled={pending || !markers.length} className="w-fit">{currentMarker ? "Confirm existing assignment" : "Assign marker"}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}

export function MarkedPdfUpload({ script, scan }: { script: string; scan: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = event.currentTarget;
    const file = new FormData(target).get("markedPdf");
    if (!(file instanceof File)) return;
    setPending(true);
    setNotice("");
    try {
      validatePdfEnvelope(new Uint8Array(await file.slice(0, 8).arrayBuffer()), file.size);
      const intent = await prepareMarkedPdf(script);
      if (!intent) throw new Error("The upload could not be authorized.");
      await uploadQuarantinedPdf(intent, file, AbortSignal.timeout(120000));
      target.reset();
      setNotice("Marked PDF uploaded for verification.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The upload failed.");
    } finally {
      router.refresh();
      setPending(false);
    }
  }
  return <form onSubmit={upload} className="mb-5 grid gap-2 rounded-xl border border-border p-4">
    <label className="grid gap-1 text-sm font-semibold">Marked answer script (PDF)
      <input className="max-w-full" type="file" name="markedPdf" accept="application/pdf,.pdf" required />
    </label>
    {scan && <p className="text-sm text-muted-foreground">{scan === "CLEAN" ? "Marked PDF verified." : scan === "REJECTED" ? "Marked PDF rejected. Upload a replacement." : "Marked PDF awaiting verification."}</p>}
    <Button type="submit" className="w-fit" disabled={pending}>{pending ? "Uploading…" : "Upload marked PDF"}</Button>
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </form>;
}

export function MarkerTotalForm({ script, maximum, earned, scan }: {
  script: string; maximum: number | null; earned: number | null; scan: string | null;
}) {
  const [state, action, pending] = useActionState(submitMarkerTotalAction, { message: "" });
  return <form action={action} className="grid gap-3 rounded-xl border border-border bg-card p-4">
    <input type="hidden" name="script" value={script} />
    <div className="grid max-w-md grid-cols-2 gap-3">
      <label className="grid gap-1 text-sm font-semibold">Marks earned
        <input type="number" name="earned" className={field} min={0} step="0.01"
          defaultValue={earned === null ? undefined : earned / 100} required />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Out of
        <input type="number" name="available" className={field} min={0.01} step="0.01"
          defaultValue={maximum === null ? undefined : maximum / 100} required />
      </label>
    </div>
    <Button type="submit" className="w-fit" disabled={pending || !scan || scan === "REJECTED"}>
      {pending ? "Submitting…" : "Submit PDF and marks"}
    </Button>
    {!scan && <p className="text-sm text-muted-foreground">Upload the marked PDF first.</p>}
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}
export function ReleasePaper({ paper, mode, count }: { paper: string; mode: "ready" | "complete"; count: number }) {
  const [state, action, pending] = useActionState(releasePaperAction, { message: "" });
  return <form action={action} className="grid gap-3 border-t border-border pt-4">
    <input type="hidden" name="paper" value={paper} />
    <input type="hidden" name="mode" value={mode} />
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="approve" required className="mt-1" />
      {mode === "complete" ? "I approve releasing all remaining marked scripts for this paper." : "I approve releasing the ready results. Blocked results stay private."}</label>
    <Button type="submit" className="w-fit" disabled={pending}>{pending ? "Releasing…" : `Release ${count} ${count === 1 ? "result" : "results"}`}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}
