import { ResponsiveTable } from "@/components/responsive-table";
import { FilterBar, FilterSearch, FilterTabs, EmptyState } from "@edupulse/ui";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { EndManagedSession } from "@/components/technical-admin-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { adminAudit, adminDate, adminSessions } from "@/features/administration/schemas";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const panel = "rounded-xl border border-border bg-card p-4";

export default async function AdministrationSecurity({ searchParams }: {
  searchParams: Promise<{ view?: string; q?: string; page?: string }>;
}) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "technical_admin") redirect(`/dashboard/${actor.role}`);
  const params = await searchParams;
  const isSessions = params.view === "sessions";
  const query = z.string().trim().max(100).safeParse(params.q).data ?? "";
  const page = z.coerce.number().int().positive().max(100_000).safeParse(params.page).data ?? 1;
  const scope = { p_user_id: actor.id, p_session_id: actor.sessionId, p_query: query };
  const db = createAdminSupabase();
  const result = isSessions ? await db.rpc("technical_admin_sessions", scope)
    : await db.rpc("technical_admin_audit", { ...scope, p_offset: (page - 1)*30 });
  const audit = !isSessions ? adminAudit.safeParse(result.data).data : undefined;
  const sessions = isSessions ? adminSessions.safeParse(result.data).data : undefined;
  const pageHref = (value: number) => `/administration/security?${new URLSearchParams({ q: query, page: String(value) })}`;

  return <section>
    <WorkspaceHeading>Security and audit</WorkspaceHeading>
    <FilterTabs aria-label="Security views" className="mb-4">
      <Link href="/administration/security" aria-current={!isSessions ? "page" : undefined}>Audit log</Link>
      <Link href="/administration/security?view=sessions" aria-current={isSessions ? "page" : undefined}>Active sessions</Link>
    </FilterTabs>
    <FilterBar action="/administration/security" role="search" aria-label="Security and audit" submitLabel="Search" className="mb-5">
      {isSessions && <input type="hidden" name="view" value="sessions" />}
      <FilterSearch label={isSessions ? "Account email" : "Audit search"} maxLength={100} defaultValue={query}
        placeholder={isSessions ? "Search account email" : "Search event, account or batch"} />
    </FilterBar>
    {result.error || (!audit && !sessions) ? <p role="alert">Security records are unavailable.</p> : null}
    {sessions && !result.error && (sessions.length ? <ul className="grid gap-3 md:grid-cols-2">{sessions.map((item) => (
      <li key={item.id} className={panel}>
        <h2 className="break-words font-semibold">{item.email ?? "Account without email"}</h2>
        <p className="text-sm capitalize text-muted-foreground">{item.role_code.replaceAll("_", " ")} / Last active {adminDate.format(new Date(item.last_activity_at))}</p>
        {item.current ? <p className="mt-2 text-sm font-medium">Current session</p> : <details className="mt-2">
          <summary className="cursor-pointer text-sm font-medium text-primary">End session</summary>
          <EndManagedSession id={item.id} />
        </details>}
      </li>
    ))}</ul> : <EmptyState>No matching active sessions.</EmptyState>)}
    {audit && !result.error && (audit.length ? (
      <ResponsiveTable label="Audit events" columns={["Event", "Account", "Batch", "Time"].map((label) => ({ label }))}
        rows={audit.slice(0, 30).map((item) => ({
          id: item.id,
          cells: [
            <span key="event" className="capitalize">{item.event_code.toLowerCase().replaceAll("_", " ")}</span>,
            item.actor ?? "System",
            item.batch ?? "Not scoped to a batch",
            <time key="time" dateTime={item.created_at}>{adminDate.format(new Date(item.created_at))}</time>,
          ],
        }))} />
    ) : <EmptyState>No matching audit events.</EmptyState>)}
    {audit && audit.length > 0 && <a href={`/administration/security/export?${new URLSearchParams({ q: query, page: String(page) })}`}
      download className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Export this page</a>}
    {audit && (page > 1 || audit.length > 30) && <nav aria-label="Audit pages" className="mt-4 flex flex-wrap items-center gap-2">
      {page > 1 && <Link className="web-action" href={pageHref(page - 1)}>Previous</Link>}
      {audit.length > 30 && <Link className="web-action" href={pageHref(page + 1)}>Next</Link>}
    </nav>}
  </section>;
}
