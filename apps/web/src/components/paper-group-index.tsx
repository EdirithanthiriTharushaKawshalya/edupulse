import { FilterBar, FilterSelect, EmptyState } from "@edupulse/ui";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { z } from "zod";
import { CreatePaperGroup } from "@/components/paper-group-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { createAdminSupabase } from "@/lib/supabase/server";

const groups = z.array(z.object({
  id: z.uuid(), title: z.string(), batch: z.string(),
}));
export const paperGroups = groups;
const batches = z.array(z.object({ id: z.uuid(), name: z.string(), groups: z.array(z.object({
  id: z.uuid(), title: z.string(), papers: z.array(z.object({ status: z.string() })),
})) }));
const panel = "rounded-xl border border-border bg-card p-4";

export async function PaperGroupIndex({ actor, available, batchId }: {
  actor: { id: string; sessionId: string; role: string };
  available: z.infer<typeof groups> | null; batchId?: string;
}) {
  const teacher = actor.role === "teacher";
  const setup = teacher ? await createAdminSupabase().rpc("teacher_paper_setup", {
    p_user_id: actor.id, p_session_id: actor.sessionId,
  }) : null;
  const parsed = batches.safeParse(setup?.data);
  const selected = parsed.success ? parsed.data.find((batch) => batch.id === batchId) : undefined;
  const list = teacher && parsed.success ? (selected ? [selected] : parsed.data).flatMap((batch) =>
    batch.groups.map((group) => ({
      ...group, batch: batch.name, open: group.papers.some(({ status }) => status === "RELEASED"),
    }))) : (available ?? []).map((group) => ({ ...group, open: true }));

  return <section>
    <WorkspaceHeading>{actor.role === "marker" ? "Assigned paper groups" : "Paper groups"}</WorkspaceHeading>
    {teacher && parsed.success && parsed.data.length > 0 && <>
      <details className={`${panel} mb-4`}>
        <summary className="cursor-pointer font-semibold text-emerald-800">New paper group</summary>
        <div className="mt-4"><CreatePaperGroup id={randomUUID()} paper={randomUUID()} batches={parsed.data} selected={selected?.id} /></div>
      </details>
      {parsed.data.length > 1 && <FilterBar action="/papers" aria-label="Filter paper groups" className="mb-4">
        <FilterSelect label="Batch" name="batch" defaultValue={selected?.id ?? ""}>
          <option value="">All batches</option>
          {parsed.data.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
        </FilterSelect>
      </FilterBar>}
    </>}
    {(teacher && (setup?.error || !parsed.success)) || (!teacher && available === null)
      ? <p role="alert">Paper groups are unavailable. Check that the paper groups database update is installed.</p>
      : list.length ? <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((group) => <li key={group.id}>
        <Link href={`/papers?lesson=${group.id}`} className={`${panel} block h-full hover:border-primary`}>
          <h2 className="break-words font-semibold text-primary">{group.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{group.batch}{teacher && !group.open ? " / No active submission" : ""}</p>
        </Link>
      </li>)}</ul>
      : <EmptyState>{teacher && parsed.success && !parsed.data.length ? "Create a batch before creating a paper group." : "No paper groups yet."}</EmptyState>}
    <Link href="/papers?view=older" className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary underline">Papers without a group</Link>
  </section>;
}
