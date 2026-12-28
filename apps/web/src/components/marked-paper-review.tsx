import { EmptyState } from "@edupulse/ui";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ReleasePaper, VerifyStudentPdf } from "@/components/paper-work-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { releaseBlockers, releaseQueueSchema } from "@/features/papers/release-queue";
import { createAdminSupabase } from "@/lib/supabase/server";

const review = z.object({
  title: z.string(), closed: z.boolean(), items: z.array(z.object({
    id: z.uuid(), student: z.string().nullable(), record: z.uuid().nullable(), state: z.string().nullable(),
    earned: z.number().nullable(), available: z.number().nullable(), feedback: z.string().nullable(),
    markedPdf: z.boolean().nullable(), markedAsset: z.uuid().nullish(), markedScan: z.string().nullish(), released: z.boolean(),
  })),
});

export async function MarkedPaperReview({ actor, paperId, lesson, inGroup = false }: {
  actor: { id: string; sessionId: string }; paperId: string; lesson?: string; inGroup?: boolean;
}) {
  const admin = createAdminSupabase();
  const scope = {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_paper_id: paperId,
  };
  const [result, summary] = await Promise.all([
    admin.rpc("teacher_paper_review", scope),
    inGroup ? null : admin.rpc("teacher_result_release_queue", scope),
  ]);
  if (!result.error && !result.data) notFound();
  const parsed = review.safeParse(result.data);
  const queue = releaseQueueSchema.safeParse(summary?.data);
  const progress = queue.success ? queue.data[0] : undefined;
  const blocked = progress ? releaseBlockers(progress) : 0;
  return <section className="max-w-4xl">
    {!inGroup && <>
      <WorkspaceHeading>Marked papers</WorkspaceHeading>
      <Link href={lesson ? `/papers?lesson=${lesson}&view=marked` : "/papers"} className="mb-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Back to Papers</Link>
    </>}
    {result.error || !parsed.success ? <p role="alert">The paper review is unavailable.</p> : <>
      <h2 className="mb-4 text-xl font-semibold">{parsed.data.title}</h2>
      {(inGroup ? parsed.data.items.some((item) => item.state === "SUBMITTED" || item.released) : parsed.data.items.length > 0) ? <ul className="mb-5 grid gap-3">{parsed.data.items.filter((item) => !inGroup || item.state === "SUBMITTED" || item.released).map((item) => (
        <li key={item.id} className="rounded-xl border border-border bg-card p-4">
          <p className="break-words font-semibold">{item.student ?? "Student account"}</p>
          <p className="text-sm">{item.earned === null || item.available === null ? "Awaiting marks" : `${item.earned / 100} / ${item.available / 100}`}
            {item.released ? " · Released" : ""}</p>
          {item.feedback && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{item.feedback}</p>}
          {item.record && item.markedPdf && <a className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
            href={`/papers/pdf/${item.record}?marked`}>Download marked PDF</a>}
          {item.state === "SUBMITTED" && item.markedAsset && item.markedScan === "PENDING" && <>
            <p className="mt-2 text-sm text-muted-foreground">Marked PDF awaiting verification</p>
            <VerifyStudentPdf asset={item.markedAsset} paper={paperId} />
          </>}
        </li>
      ))}</ul> : <EmptyState>No marked scripts to review yet.</EmptyState>}
      {!inGroup && (progress ? <section className="grid gap-3 rounded-xl border border-border bg-card p-5" aria-labelledby="publish-heading">
        <h3 id="publish-heading" className="font-semibold">Publish results</h3>
        <p className="text-sm">{progress.ready} ready · {progress.released} released · {progress.missing} without a submission</p>
        {blocked > 0 && <ul className="list-disc pl-5 text-sm text-muted-foreground">
          {progress.upload_scan > 0 && <li>{progress.upload_scan} awaiting answer PDF verification</li>}
          {progress.awaiting_marks > 0 && <li>{progress.awaiting_marks} awaiting marks</li>}
          {progress.marked_pdf_scan > 0 && <li>{progress.marked_pdf_scan} awaiting marked PDF verification</li>}
        </ul>}
        {!progress.closed ? <p className="text-sm">Results can be released after the submission window closes.</p>
          : progress.ready > 0 ? <>
            {blocked > 0 && <p className="text-sm">Wait for the remaining scripts to publish the whole paper together, or release the ready results now.</p>}
            <ReleasePaper paper={paperId} count={progress.ready} mode={blocked ? "ready" : "complete"} />
          </> : <EmptyState>No additional results are ready to release.</EmptyState>}
      </section> : <p role="alert">Release status is unavailable. Apply the result release database update.</p>)}
    </>}
  </section>;
}
