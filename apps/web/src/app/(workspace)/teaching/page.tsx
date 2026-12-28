import { EmptyState } from "@edupulse/ui";
import { randomUUID } from "node:crypto";
import { ActionDialog } from "@/components/action-dialog";
import { z } from "zod";
import { BatchDeletionForm } from "@/components/auth/batch-deletion-forms";
import { createAdminSupabase } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { CreateBatchForm, LearningExtensionForm } from "@/components/auth/teaching-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { getTeacherBatches } from "@/features/batches/server/teacher-batches";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";

const localDate = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Colombo" });

export default async function Teaching() {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const [batches, deletion] = await Promise.all([
    getTeacherBatches(actor),
    createAdminSupabase().rpc("batch_deletion_workspace", { p_user_id: actor.id, p_session_id: actor.sessionId }),
  ]);
  const requests = z.array(z.object({
    batchId: z.uuid(), canDeleteUnused: z.boolean().default(false), canRequest: z.boolean(), requestedAt: z.string().nullable(), approvedAt: z.string().nullable(),
  })).safeParse(deletion.data);
  const byBatch = new Map(requests.success ? requests.data.map((item) => [item.batchId, item]) : []);
  const today = localDate.format(new Date());

  return <section>
    <WorkspaceHeading>Batches</WorkspaceHeading>
    {!batches ? <p role="alert">The batch list is unavailable.</p> : (
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <section className="grid gap-4" aria-label="Assigned batches">
          {!batches.length && <EmptyState>You have no assigned batches yet. Create a batch to get started.</EmptyState>}
          {batches.map((batch) => {
            const learningExpiry = batch.learningAccessUntil ?? batch.defaultLearningExpiry;
            const expired = learningExpiry && learningExpiry < today;
            return (
              <article key={batch.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <h2 className="break-words text-xl font-semibold">{batch.name}</h2>
                <p className="text-sm text-muted-foreground">{batch.students} active students · {batch.medium === "si" ? "Sinhala" : "English"}</p>
                <p className="mt-1 text-sm">{batch.startsOn} to {batch.endsOn}</p>
                {learningExpiry && <p className="status-badge mt-3" data-tone={expired ? "warning" : "positive"}>
                  {expired ? "Learning access expired" : "Learning access through"} <time dateTime={learningExpiry}>{learningExpiry}</time>
                </p>}
                <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
                  <ActionDialog label="Edit batch" title={`Edit ${batch.name}`} icon="edit">
                    <CreateBatchForm id={batch.id} existing={batch} />
                  </ActionDialog>
                  {batch.defaultLearningExpiry && <ActionDialog label="Learning access" title="Learning access expiry" icon="date">
                    <LearningExtensionForm batchId={batch.id} until={batch.learningAccessUntil} defaultExpiry={batch.defaultLearningExpiry} />
                  </ActionDialog>}
                  <ActionDialog label="Delete batch" title={`Delete ${batch.name}`} icon="remove" tone="danger">
                    {batch.endsOn < today && <a href={`/teaching/export/${batch.id}`} download
                      className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Download Excel report</a>}
                    {byBatch.get(batch.id)?.approvedAt ? <p className="mt-3 text-sm font-medium">Approved. Permanent deletion pending.</p>
                      : byBatch.get(batch.id)?.requestedAt ? <p className="mt-3 text-sm font-medium">Awaiting technical administrator approval.</p>
                        : byBatch.get(batch.id)?.canDeleteUnused ? <>
                          <p className="mt-2 text-sm">This batch is unused. Deleting it removes its setup from the database.</p>
                          <BatchDeletionForm batchId={batch.id} name={batch.name} unused />
                        </> : batch.endsOn < today && byBatch.get(batch.id)?.canRequest ? <>
                          <p className="mt-2 text-sm">Save the workbook before requesting deletion of the batch, its student records, and related files.</p>
                          <BatchDeletionForm batchId={batch.id} name={batch.name} />
                        </> : <p className="mt-3 text-sm">{!requests.success ? "Deletion is unavailable right now."
                          : batch.endsOn < today ? "You can request deletion once a new batch starts."
                            : "Batches with linked records require administrator review. The Excel report is available after the batch ends."}</p>}
                  </ActionDialog>
                </div>
              </article>
            );
          })}
        </section>
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="mb-4 text-xl font-semibold">Create a batch</h2>
          <CreateBatchForm id={randomUUID()} />
        </section>
      </div>
    )}
  </section>;
}
