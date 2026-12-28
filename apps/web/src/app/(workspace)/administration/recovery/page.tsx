import { EmptyState, FilterTabs, StatusBadge } from "@edupulse/ui";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { HandleRecoveryRequest } from "@/components/handle-recovery-request";
import { WorkspaceHeading } from "@/components/workspace";
import { adminDate } from "@/features/administration/schemas";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const timestamp = z.iso.datetime({ offset: true });
const requests = z.array(z.object({
  id: z.uuid(), email: z.email(), message: z.string(), created_at: timestamp, handled_at: timestamp.nullable(),
}));

export default async function RecoveryRequests({ searchParams }: {
  searchParams: Promise<{ view?: string; page?: string }>;
}) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "technical_admin") redirect(`/dashboard/${actor.role}`);

  const params = await searchParams;
  const handled = params.view === "handled";
  const page = z.coerce.number().int().min(1).max(10000).safeParse(params.page).data ?? 1;
  const response = await createAdminSupabase().rpc("list_account_recovery_requests", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_handled: handled, p_offset: (page - 1) * 25,
  });
  const inbox = requests.safeParse(response.data);
  const base = "/administration/recovery";
  const pageLink = (number: number) => `${base}?view=${handled ? "handled" : "open"}&page=${number}`;

  return <section>
    <WorkspaceHeading>Recovery requests</WorkspaceHeading>
    <p className="mb-4 max-w-2xl text-sm text-muted-foreground">Verify the requester’s identity through your established support channel before helping with account access.</p>
    <FilterTabs aria-label="Recovery request views" className="mb-5">
      <Link href={base} aria-current={!handled ? "page" : undefined}>Open</Link>
      <Link href={`${base}?view=handled`} aria-current={handled ? "page" : undefined}>Handled</Link>
    </FilterTabs>
    {response.error || !inbox.success ? <p role="alert">Recovery requests are unavailable. Check that the account recovery migration has been applied.</p>
      : inbox.data.length ? <ul className="grid gap-3">{inbox.data.slice(0, 25).map((request) => (
        <li key={request.id} className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="wrap-anywhere font-semibold">{request.email}</h2>
              <time className="text-sm text-muted-foreground" dateTime={request.created_at}>{adminDate.format(new Date(request.created_at))}</time>
            </div>
            <StatusBadge tone={request.handled_at ? "positive" : "neutral"}>{request.handled_at ? "Handled" : "Open"}</StatusBadge>
          </div>
          <p className="mt-3 whitespace-pre-wrap wrap-anywhere text-sm">{request.message}</p>
          {request.handled_at
            ? <p className="mt-3 text-sm text-muted-foreground">Handled <time dateTime={request.handled_at}>{adminDate.format(new Date(request.handled_at))}</time></p>
            : <HandleRecoveryRequest id={request.id} />}
        </li>
      ))}</ul> : <EmptyState>{handled ? "No handled requests." : "No open recovery requests."}</EmptyState>}
    {inbox.success && (page > 1 || inbox.data.length > 25) && <nav aria-label="Recovery request pages" className="mt-4 flex flex-wrap gap-2">
      {page > 1 && <Link href={pageLink(page - 1)} className="web-action">Previous</Link>}
      {inbox.data.length > 25 && <Link href={pageLink(page + 1)} className="web-action">Next</Link>}
    </nav>}
  </section>;
}
