"use client";

import { useRouter } from "next/navigation";
import { PdfUploadForm } from "@edupulse/ui";
import { validatePdfEnvelope } from "@edupulse/validation";
import { uploadQuarantinedPdf } from "@edupulse/api-client";
import { createWebSubmissionIntent } from "@/features/submissions/server/web-upload";

export function PaperUpload({ assignmentId, finalOnUpload, closesAt }: { assignmentId: string; finalOnUpload?: boolean; closesAt?: string }) {
  const router = useRouter();

  return <PdfUploadForm finalOnUpload={finalOnUpload} closesAt={closesAt} onUpload={async (file) => {
    validatePdfEnvelope(new Uint8Array(await file.slice(0, 8).arrayBuffer()), file.size);
    const intent = await createWebSubmissionIntent(assignmentId);
    if (!intent) throw new Error("Upload not authorized. Check your submission deadline and batch access.");
    if (intent.state === "FINALIZED") {
      router.refresh();
      throw new Error("A PDF has already been uploaded for this paper. It cannot be replaced.");
    }
    await uploadQuarantinedPdf(intent, file, AbortSignal.timeout(120000));
    router.refresh();
  }} />;
}
