"use client";

import { useActionState, useState } from "react";
import { Button } from "@edupulse/ui";
import { saveDriveLessonAction } from "@/features/recordings/server/lesson-actions";

import { startDriveLessonUpload } from "@/features/recordings/server/upload-action";

const field = "min-h-11 rounded-lg border border-border bg-card px-3";

export function DriveLessonForm({ id, batches, lesson }: {
  id: string; batches: { id: string; name: string }[];
  lesson?: { batch_id: string; title: string; billing_month: string; url: string };
}) {
  const [state, action, pending] = useActionState(saveDriveLessonAction, { message: "" });
  const [batch, setBatch] = useState(lesson?.batch_id ?? "");
  const [link, setLink] = useState(lesson?.url ?? "");
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");

  async function upload(file: File) {
    setUploading(true);
    setUploadStatus("Uploading to Drive...");
    try {
      const session = await startDriveLessonUpload({ batchId: batch, name: file.name, mimeType: file.type, bytes: file.size });
      if (!session.uploadUrl) {
        setUploadStatus(session.message ?? "Upload unavailable.");
        return;
      }
      const response = await fetch(session.uploadUrl, {
        method: "PUT", headers: { "Content-Type": file.type }, body: file, credentials: "omit",
      });
      const uploaded = await response.json();
      if (!response.ok || typeof uploaded.id !== "string" || !/^[A-Za-z0-9_-]{10,150}$/.test(uploaded.id)) {
        throw new Error("Upload failed");
      }
      setLink(`https://drive.google.com/file/d/${uploaded.id}/view`);
      setUploadStatus("Uploaded. Save the lesson to share it with eligible students.");
    } catch {
      setUploadStatus("Upload failed. You can upload in Drive and paste the link here.");
    } finally {
      setUploading(false);
    }
  }

  return <div className="grid gap-3">
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      <label className="grid gap-1 text-sm">Lesson title<input className={field} name="title" defaultValue={lesson?.title} maxLength={120} required /></label>
      <label className="grid gap-1 text-sm">Batch<select className={field} name="batch" value={batch} onChange={(event) => setBatch(event.target.value)} required>
        <option value="" disabled>Select a batch</option>
        {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm">Billing month<input className={field} name="month" type="month" defaultValue={lesson?.billing_month.slice(0,7)} required /></label>
      <label className="grid gap-1 text-sm">Google Drive video link<input className={field} name="url" type="url" value={link} onChange={(event) => setLink(event.target.value)} required /></label>
      <details>
        <summary className="cursor-pointer text-sm text-primary">Upload a video to Drive</summary>
        <input type="file" aria-label="Upload a video to Drive" accept="video/mp4,video/webm,video/quicktime"
          className="mt-2 text-sm" disabled={!batch || uploading || pending}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(file);
          }} />
        {!batch && <p className="text-sm text-muted-foreground">Select a batch first.</p>}
      </details>
      {uploadStatus && <p role="status" className="text-sm">{uploadStatus}</p>}
      <Button type="submit" name="operation" value="save" disabled={pending || uploading}>{lesson ? "Save changes" : "Add lesson"}</Button>
    </form>
    {lesson && <details>
      <summary className="cursor-pointer text-sm font-medium text-destructive">Remove lesson</summary>
      <form action={action} className="mt-2">
        <input type="hidden" name="id" value={id} />
        <Button type="submit" name="operation" value="remove" disabled={pending}>Confirm removal</Button>
      </form>
    </details>}
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </div>;
}
