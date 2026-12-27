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
    <nav aria-label="Security views" className="mb-4 flex gap-4">
      <Link href="/administration/security" aria-current={!isSessions ? "page" : undefined} className="py-2 text-sm font-semibold text-primary underline">Audit log</Link>
      <Link href="/administration/security?view=sessions" aria-current={isSessions ? "page" : undefined} className="py-2 text-sm font-semibold text-primary underline">Active sessions</Link>
    </nav>
    <form action="/administration/security" className="mb-5 flex flex-wrap gap-2">
      {isSessions && <input type="hidden" name="view" value="sessions" />}
      <input aria-label={isSessions ? "Account email" : "Audit search"} name="q" maxLength={100} defaultValue={query}
        className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm"
        placeholder={isSessions ? "Search account email" : "Search event, account or batch"} />
      <button className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Search</button>
    </form>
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
    ))}</ul> : <p>No matching active sessions.</p>)}
    {audit && !result.error && (audit.length ? <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted"><tr>
          {["Event", "Account", "Batch", "Time"].map((cell) => <th key={cell} scope="col" className="px-4 py-3">{cell}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-border">{audit.slice(0,30).map((item) => <tr key={item.id}>
          <th scope="row" className="px-4 py-3 font-medium capitalize">{item.event_code.toLowerCase().replaceAll("_", " ")}</th>
          <td className="px-4 py-3">{item.actor ?? "System"}</td>
          <td className="px-4 py-3">{item.batch ?? "Not scoped to a batch"}</td>
          <td className="whitespace-nowrap px-4 py-3"><time dateTime={item.created_at}>{adminDate.format(new Date(item.created_at))}</time></td>
        </tr>)}</tbody>
      </table>
    </div> : <p>No matching audit events.</p>)}
    {audit && audit.length > 0 && <a href={`/administration/security/export?${new URLSearchParams({ q: query, page: String(page) })}`}
      download className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Export this page</a>}
    {audit && (page > 1 || audit.length > 30) && <nav aria-label="Audit pages" className="mt-4 flex gap-4 text-sm text-primary">
      {page > 1 && <Link href={pageHref(page-1)}>Previous</Link>}
      {audit.length > 30 && <Link href={pageHref(page+1)}>Next</Link>}
    </nav>}
  </section>;
}
