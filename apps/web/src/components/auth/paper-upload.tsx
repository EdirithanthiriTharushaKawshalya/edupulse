"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@edupulse/ui";
import { validatePdfEnvelope } from "@edupulse/validation";
import { uploadQuarantinedPdf } from "@edupulse/api-client";
import { createWebSubmissionIntent } from "@/features/submissions/server/web-upload";

export function PaperUpload({ assignmentId }: { assignmentId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("paper");
    if (!(file instanceof File)) return;
    setPending(true);
    setMessage("");
    try {
      validatePdfEnvelope(new Uint8Array(await file.slice(0, 8).arrayBuffer()), file.size);
      const intent = await createWebSubmissionIntent(assignmentId);
      if (!intent) throw new Error("Upload not authorized. Check the submission deadline and your batch access, or ask your teacher for help.");
      await uploadQuarantinedPdf(intent, file, AbortSignal.timeout(120000));
      form.reset();
      setMessage("PDF uploaded for verification. It has not been accepted yet.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The upload could not be completed.");
    } finally {
      setPending(false);
    }
  }
  return <form className="my-2 grid gap-2 rounded-lg border border-border p-3" onSubmit={submit}>
    <label className="grid gap-1 text-sm">Answer script PDF
      <input name="paper" className="max-w-full" type="file" accept="application/pdf,.pdf" required />
    </label>
    <Button disabled={pending} type="submit">{pending ? "Uploading..." : "Upload PDF"}</Button>
    {message && <p role="status" className="text-sm">{message}</p>}
  </form>;
}
