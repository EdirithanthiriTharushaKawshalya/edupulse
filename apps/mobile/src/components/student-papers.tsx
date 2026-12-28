"use client";

import { useEffect, useState } from "react";
import type { z } from "zod";
import { finalizedGroupSubmissionState, type studentWorkspaceResponses } from "@edupulse/validation";
import { Button, EmptyState, GroupSubmissionStatus, PdfUploadForm, StatusBadge } from "@edupulse/ui";
import { getApiClient } from "@/lib/api/client";

type Groups = z.infer<typeof studentWorkspaceResponses.paperGroups>;
type Papers = z.infer<typeof studentWorkspaceResponses.papers>;
const panel = "min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm";
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
const unavailable: Partial<Record<string, string>> = {
  ACCESS_RESTRICTED: "Learning access is restricted. Contact your teacher.",
  WINDOW_CLOSED: "The submission window has closed.",
  REPLACEMENT_LOCKED: "This accepted submission can no longer be replaced.",
};

export function StudentPapers({ token, onSessionExpired }: { token: string; onSessionExpired: () => void }) {
  const [groups, setGroups] = useState<Groups | null>(null);
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [papers, setPapers] = useState<Papers | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const api = getApiClient();
      if (!api) throw new Error("WORKSPACE_UNAVAILABLE");
      setError("");
      if (selected === undefined) setGroups(await api.studentWorkspace(token, { action: "paperGroups" }, controller.signal));
      else {
        const next = await api.studentWorkspace(token, { action: "papers", group: selected }, controller.signal);
        setPapers(next);
      }
    }
    void load().catch((failure: unknown) => {
      if (controller.signal.aborted) return;
      if (failure instanceof Error && failure.message === "SESSION_EXPIRED") onSessionExpired();
      else setError("Papers are unavailable. Try refreshing.");
    });
    return () => controller.abort();
  }, [selected, token, revision, onSessionExpired]);

  async function upload(file: File, assignmentId: string) {
    setPending(true);
    try {
      const api = getApiClient();
      if (!api) throw new Error("The upload service is unavailable.");
      await api.uploadSubmission(assignmentId, file, token, AbortSignal.timeout(120000));
    } catch (failure) {
      if (failure instanceof Error && failure.message === "SESSION_EXPIRED") onSessionExpired();
      if (failure instanceof Error && failure.message === "SUBMISSION_FINALIZED") {
        setRevision((current) => current + 1);
        throw new Error("A PDF has already been uploaded for this paper. It cannot be replaced.");
      }
      throw failure;
    } finally {
      setPending(false);
    }
  }

  function open(group: string | null | undefined) {
    setPapers(null);
    setSelected(group);
  }

  return <section className="grid gap-3">
    <div className="flex flex-wrap items-center gap-2">
      {selected !== undefined && <Button className="border border-border bg-card text-primary" disabled={pending} onClick={() => open(undefined)}>All paper groups</Button>}
      <Button className="border border-border bg-card text-primary" disabled={pending} onClick={() => setRevision((value) => value + 1)}>Refresh</Button>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-100 p-3 text-sm text-red-900">{error}</p>}
    {selected === undefined ? <>
      {groups?.map((group) => <button type="button" key={group.id} className={`${panel} text-left`} onClick={() => open(group.id)}>
        <span className="block break-words font-semibold">{group.title}</span>
        <span className="text-sm text-muted-foreground">{group.batch}</span>
      </button>)}
      {groups && <Button className="w-fit border border-border bg-card text-primary" onClick={() => open(null)}>Papers without a group</Button>}
      {!groups && !error && <p>Loading paper groups…</p>}
      {groups?.length === 0 && <EmptyState>No paper groups yet.</EmptyState>}
    </> : <>
      <h2 className="break-words text-lg font-semibold">{groups?.find((item) => item.id === selected)?.title ?? "Papers without a group"}</h2>
      {papers?.items.length ? papers.items.map((item) => {
        const status = papers.uploadStates[item.id];
        const finalState = finalizedGroupSubmissionState(item, status);
        const closesAt = item.lesson_group_id ? item.deadline : item.late_until;
        return <article key={item.id} className={panel}>
          <h3 className="break-words font-semibold">{item.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{item.batch} · Due {date.format(new Date(item.deadline))}</p>
          {item.instructions && <details className="mt-3 rounded-xl border border-border p-3">
            <summary className="cursor-pointer font-medium">Paper instructions</summary>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.instructions}</p>
          </details>}
          {item.accepted && <StatusBadge className="mt-3" tone={item.eligibility === "LATE" ? "warning" : "positive"}>
            Submission accepted {date.format(new Date(item.accepted))} · {item.eligibility === "LATE" ? "Late" : "On time"}
          </StatusBadge>}
          {!finalState && item.pending_scan && <StatusBadge className="mt-3" tone="warning">PDF awaiting verification</StatusBadge>}
          {finalState ? <GroupSubmissionStatus state={finalState} /> : item.can_submit && (!status || status === "OPEN") &&
            <PdfUploadForm disabled={pending} finalOnUpload={Boolean(item.lesson_group_id)} closesAt={closesAt} onUpload={(file) => upload(file, item.id)} />}
          {!finalState && status && unavailable[status] && <p className="mt-3 text-sm text-muted-foreground">{unavailable[status]}</p>}
          {!finalState && !status && !item.can_submit && !item.accepted && !item.pending_scan && <p className="mt-3 text-sm text-muted-foreground">Uploads are unavailable for this paper.</p>}
          {item.released_at && item.score_hundredths !== null && item.available_hundredths !== null && <div className="mt-3 rounded-xl bg-muted p-3">
            <p className="font-semibold">Released mark: {item.score_hundredths / 100} / {item.available_hundredths / 100}</p>
            {item.feedback && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{item.feedback}</p>}
          </div>}
        </article>;
      }) : !error && (papers ? <EmptyState>No papers are assigned to you in this group.</EmptyState> : <p>Loading papers…</p>)}
    </>}
  </section>;
}
