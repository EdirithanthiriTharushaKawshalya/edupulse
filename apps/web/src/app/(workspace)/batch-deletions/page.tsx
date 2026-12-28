import { EmptyState } from "@edupulse/ui";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ApproveBatchDeletionForm } from "@/components/auth/batch-deletion-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const time = z.iso.datetime({ offset: true });
const requests = z.array(z.object({
  id: z.uuid(), batch_name: z.string(), teacher: z.string(), requested_at: time,
  approved_at: time.nullable(), deleted_at: time.nullable(),
}));
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" });

export default async function BatchDeletions() {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "technical_admin") redirect(`/dashboard/${actor.role}`);
  const response = await createAdminSupabase().rpc("batch_deletion_workspace", {
    p_user_id: actor.id, p_session_id: actor.sessionId,
  });
  const result = requests.safeParse(response.data);
  return <section>
    <WorkspaceHeading>Batch deletions</WorkspaceHeading>
    <p className="mb-4 text-sm text-muted-foreground">Approval records your decision. Permanent deletion is pending the approved retention and backup process.</p>
    {response.error || !result.success ? <p role="alert">Deletion requests are unavailable.</p> :
      result.data.length ? <ul className="grid gap-3">{result.data.map((item) =>
        <li key={item.id} className="rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">{item.batch_name}</h2>
          <p className="text-sm text-muted-foreground">{item.teacher} requested on {date.format(new Date(item.requested_at))}</p>
          {item.deleted_at ? <p className="mt-2 text-sm">Deleted on {date.format(new Date(item.deleted_at))}</p>
            : item.approved_at ? <p className="mt-2 text-sm">Approved. Permanent deletion pending.</p>
              : <ApproveBatchDeletionForm id={item.id} />}
        </li>)}</ul> : <EmptyState>No deletion requests.</EmptyState>}
  </section>;
}
