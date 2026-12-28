import { FilterTabs, EmptyState } from "@edupulse/ui";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { IncidentForm, IncidentUpdateForm, MaintenanceForm, OperationsEvidenceForm } from "@/components/technical-admin-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { adminDate, adminOperations } from "@/features/administration/schemas";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const panel = "rounded-xl border border-border bg-card p-4";
const tabs = { backups: "Backups and restores", maintenance: "Maintenance", incidents: "Incidents" } as const;

export default async function AdministrationOperations({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "technical_admin") redirect(`/dashboard/${actor.role}`);
  const { view } = await searchParams;
  const active = view === "maintenance" || view === "incidents" ? view : "backups";
  const result = await createAdminSupabase().rpc("technical_admin_operations", {
    p_user_id: actor.id, p_session_id: actor.sessionId,
  });
  const parsed = adminOperations.safeParse(result.data);
  const data = result.error ? null : parsed.data;
  return <section>
    <WorkspaceHeading>Operations</WorkspaceHeading>
    <FilterTabs aria-label="Operations views" className="mb-4">
      {Object.entries(tabs).map(([key, label]) => <Link key={key} aria-current={key === active ? "page" : undefined}
        href={`/administration/operations?view=${key}`}>{label}</Link>)}
    </FilterTabs>
    {!data ? <p role="alert">Operations records are unavailable.</p> : <>
      {active === "backups" && <>
        <details className={`${panel} mb-4`}>
          <summary className="cursor-pointer font-semibold">Record a backup or restore test</summary>
          <p className="mt-2 text-sm text-muted-foreground">Record the outcome of work performed through the approved backup process.</p>
          <OperationsEvidenceForm id={randomUUID()} />
        </details>
        {data.evidence.length ? <ul className="grid gap-3 md:grid-cols-2">{data.evidence.map((item) => <li key={item.id} className={panel}>
          <h2 className="font-semibold">{item.kind === "BACKUP" ? "Backup" : "Restore test"} / {item.outcome === "SUCCEEDED" ? "Succeeded" : "Failed"}</h2>
          <p className="mt-1 break-words text-sm">{item.reference}</p>
          <p className="text-sm text-muted-foreground">{adminDate.format(new Date(item.completed_at))}</p>
        </li>)}</ul> : <EmptyState>No backup or restore outcomes recorded.</EmptyState>}
      </>}
      {active === "maintenance" && <>
        <details className={`${panel} mb-4`}>
          <summary className="cursor-pointer font-semibold">New maintenance notice</summary>
          <p className="mt-2 text-sm text-muted-foreground">Scheduled maintenance requires 48 hours notice and must avoid classes and the 24 hours before paper deadlines.</p>
          <MaintenanceForm id={randomUUID()} />
        </details>
        {data.maintenance.length ? <ul className="grid gap-3">{data.maintenance.map((item) => <li key={item.id} className={panel}>
          <h2 className="break-words font-semibold">{item.title}{item.emergency ? " / Emergency" : ""}</h2>
          <p className="text-sm text-muted-foreground">{adminDate.format(new Date(item.starts_at))} to {adminDate.format(new Date(item.ends_at))}</p>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.message}</p>
        </li>)}</ul> : <EmptyState>No maintenance notices recorded.</EmptyState>}
      </>}
      {active === "incidents" && <>
        <details className={`${panel} mb-4`}>
          <summary className="cursor-pointer font-semibold">Record an incident</summary>
          <IncidentForm id={randomUUID()} />
        </details>
        {data.incidents.length ? <ul className="grid gap-3">{data.incidents.map((item) => <li key={item.id} className={panel}>
          <h2 className="break-words font-semibold">{item.title}</h2>
          <p className="text-sm capitalize text-muted-foreground">{item.severity.toLowerCase()} / {item.resolved_at ? "Resolved" : "Open"}</p>
          <p className="mt-2 text-sm">Reported {adminDate.format(new Date(item.reported_at))}</p>
          {item.first_response_at && <p className="text-sm">First logged response {adminDate.format(new Date(item.first_response_at))}</p>}
          {item.resolved_at && <p className="text-sm">Resolved {adminDate.format(new Date(item.resolved_at))}</p>}
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-primary">Progress and resolution</summary>
            <ol className="mt-2 divide-y divide-border">{item.updates.map((update) => <li className="py-2 text-sm" key={update.id}>
              <time className="text-muted-foreground" dateTime={update.created_at}>{adminDate.format(new Date(update.created_at))}</time>
              <p className="whitespace-pre-wrap break-words">{update.body}</p>
            </li>)}</ol>
            {!item.resolved_at && <IncidentUpdateForm id={randomUUID()} incident={item.id} />}
          </details>
        </li>)}</ul> : <EmptyState>No incidents recorded.</EmptyState>}
      </>}
    </>}
  </section>;
}
