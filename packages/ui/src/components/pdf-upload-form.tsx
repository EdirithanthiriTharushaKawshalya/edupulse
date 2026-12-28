"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "./button";
import { GroupSubmissionStatus } from "./status";

export function PdfUploadForm({ onUpload, disabled = false, label = "Answer script PDF", submitLabel = "Upload PDF", finalOnUpload = false, closesAt }: {
  onUpload: (file: File) => Promise<void>;
  disabled?: boolean;
  label?: string;
  submitLabel?: string;
  finalOnUpload?: boolean;
  closesAt?: string;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [closedAt, setClosedAt] = useState<string>();
  const [feedback, setFeedback] = useState<{ text: string; failed: boolean } | null>(null);

  useEffect(() => {
    if (!closesAt) return;
    const cutoff = Date.parse(closesAt);
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      const delay = cutoff - Date.now();
      if (delay <= 0) setClosedAt(closesAt);
      else timer = setTimeout(schedule, Math.min(delay, 2_147_483_647));
    }
    function recheck() {
      clearTimeout(timer);
      schedule();
    }
    timer = setTimeout(schedule, 0);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [closesAt]);

  function clearFile() {
    setFile(null);
    if (picker.current) picker.current.value = "";
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || disabled || inFlight.current) return;
    if (closesAt && Date.now() >= Date.parse(closesAt)) {
      setClosedAt(closesAt);
      return;
    }
    inFlight.current = true;
    setPending(true);
    setFeedback(null);
    try {
      await onUpload(file);
      clearFile();
      setFeedback({ text: "PDF uploaded and awaiting verification.", failed: false });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "The PDF could not be uploaded.", failed: true });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  if (finalOnUpload && feedback && !feedback.failed) return <div role="status"><GroupSubmissionStatus state="PENDING_VERIFICATION" /></div>;

  if (closesAt && closedAt === closesAt) return <p role="status" className="mt-3 text-sm text-muted-foreground">The submission deadline has passed.</p>;

  return <form className="pdf-upload mt-3 grid min-w-0 gap-3 rounded-xl border border-border bg-muted/40 p-3 sm:p-4" onSubmit={submit}>
    <div>
      <p className="text-sm font-semibold">{label}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">PDF only, up to 25 MB.{finalOnUpload && " You can upload it only once."}</p>
    </div>
    <input ref={picker} hidden aria-label={label} type="file" name="paper" accept="application/pdf,.pdf"
      disabled={pending || disabled} onChange={(event) => {
        const next = event.currentTarget.files?.[0];
        if (next) {
          setFile(next);
          setFeedback(null);
        }
      }} />
    {file && <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
      <p className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere] font-medium">{file.name}</p>
      <button type="button" disabled={pending || disabled} onClick={() => { clearFile(); setFeedback(null); }}
        className="min-h-11 rounded-full px-3 text-xs font-semibold text-muted-foreground hover:bg-muted">Remove</button>
    </div>}
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" disabled={pending || disabled} className="rounded-full border border-border bg-card text-primary"
        onClick={() => {
          if (closesAt && Date.now() >= Date.parse(closesAt)) setClosedAt(closesAt);
          else picker.current?.click();
        }}>{file ? "Change PDF" : "Choose PDF"}</Button>
      <Button type="submit" className="rounded-full" disabled={!file || pending || disabled}>{pending ? "Uploading..." : submitLabel}</Button>
    </div>
    {feedback && <p role={feedback.failed ? "alert" : "status"} className="text-sm" data-upload-feedback={feedback.failed ? "error" : "pending"}>{feedback.text}</p>}
  </form>;
}
