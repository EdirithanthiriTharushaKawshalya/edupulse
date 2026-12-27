"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@edupulse/ui";
import { sendAnnouncementAction, sendMessageAction } from "@/features/communications/server/actions";

const input = "min-h-11 rounded-lg border border-border bg-card px-3";

export function MessageComposer({ id, batch, contact }: { id: string; batch: string; contact: string }) {
  const [state, action, pending] = useActionState(sendMessageAction, { message: "" });

  return <form action={action} className="grid gap-3 border-t border-border pt-4">
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="batch" value={batch} />
    <input type="hidden" name="contact" value={contact} />
    <label className="grid gap-1 text-sm font-medium">Message
      <textarea name="body" maxLength={2000} rows={3} required className="rounded-lg border border-border bg-card p-3" />
    </label>
    <Button type="submit" disabled={pending} className="w-fit">{pending ? "Sending…" : "Send message"}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}

export function ConversationRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}

export function AnnouncementComposer({ id, batches, wholeBatch = false }: { id: string; wholeBatch?: boolean; batches: {
  id: string; name: string; students: { id: string; email: string | null }[];
}[] }) {
  const [state, action, pending] = useActionState(sendAnnouncementAction, { message: "" });
  const [batchId, setBatchId] = useState("");
  const batch = batches.find((item) => item.id === batchId);

  return <form action={action} className="grid gap-3">
    <input type="hidden" name="id" value={state.nextId ?? id} />
    <label className="grid gap-1 text-sm font-medium">Batch
      <select name="batch" className={input} value={batchId} onChange={(event) => setBatchId(event.target.value)} required>
        <option value="">Select a batch</option>
        {batches.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
      </select>
    </label>
    {!wholeBatch && <label className="grid gap-1 text-sm font-medium">Send to
      <select key={batchId} name="student" className={input} disabled={!batch?.students.length}>
        <option value="">Everyone in this batch</option>
        {batch?.students.map((student) => <option value={student.id} key={student.id}>{student.email ?? "Student account"}</option>)}
      </select>
    </label>}
    {batch && !batch.students.length && <p className="text-sm text-muted-foreground">This batch has no active students.</p>}
    <label className="grid gap-1 text-sm font-medium">Title<input name="title" maxLength={120} className={input} required /></label>
    <label className="grid gap-1 text-sm font-medium">Announcement
      <textarea name="body" maxLength={2000} rows={4} required className="rounded-lg border border-border bg-card p-3" />
    </label>
    <Button type="submit" disabled={pending || !batch?.students.length} className="w-fit">{pending ? "Sending…" : "Send announcement"}</Button>
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}
