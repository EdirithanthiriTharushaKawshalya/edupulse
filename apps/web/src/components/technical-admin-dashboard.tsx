import { EmptyState } from "@edupulse/ui";
import Link from "next/link";
import { WorkspaceHeading } from "@/components/workspace";
import { adminDate, adminOverview } from "@/features/administration/schemas";
import { createAdminSupabase } from "@/lib/supabase/server";

const card = "rounded-xl border border-border bg-card p-4";
const label = "text-sm text-muted-foreground";
const number = new Intl.NumberFormat("en-LK");

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${number.format(Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export async function TechnicalAdminDashboard({ actor }: { actor: { id: string; sessionId: string } }) {
  const result = await createAdminSupabase().rpc("technical_admin_overview", {
    p_user_id: actor.id, p_session_id: actor.sessionId,
  });
  const parsed = adminOverview.safeParse(result.data);
  const data = result.error ? null : parsed.data;
  const backupFailed = data?.backupLastFailure &&
    (!data.backupLastSuccess || Date.parse(data.backupLastFailure) > Date.parse(data.backupLastSuccess));

  return <section>
    <WorkspaceHeading banner="technical_admin">Technical administration</WorkspaceHeading>
    <nav aria-label="Administration tools" className="mb-5 flex flex-wrap gap-4">
      <Link href="/administration/security" className="min-h-11 py-3 text-sm font-semibold text-primary underline">Security and audit</Link>
      <Link href="/administration/recovery" className="web-action">Recovery requests</Link>
      <Link href="/administration/operations" className="min-h-11 py-3 text-sm font-semibold text-primary underline">Operations</Link>
      <Link href="/batch-deletions" className="min-h-11 py-3 text-sm font-semibold text-primary underline">Batch deletions</Link>
    </nav>
    {!data ? <p role="alert" className={card}>System status is unavailable. Check the database connection and the administration migration.</p> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <article className={card}>
          <h2 className="font-semibold">System health</h2>
          <p className="mt-2 text-sm font-medium text-emerald-800">Database responded</p>
          <p className={label}>Checked {adminDate.format(new Date(data.checkedAt))}</p>
          <p className={`mt-2 ${label}`}>Historical uptime requires external monitoring.</p>
        </article>
        <article className={card}>
          <h2 className="font-semibold">Private document storage</h2>
          {data.storage.length ? <ul className="mt-2 space-y-1 text-sm">{data.storage.map((bucket) =>
            <li key={bucket.bucket}>{bucket.bucket} / {number.format(bucket.files)} files / {size(bucket.bytes)} recorded</li>,
          )}</ul> : <EmptyState className="mt-2">No document records.</EmptyState>}
        </article>
        <article className={card}>
          <h2 className="font-semibold">Drive permissions</h2>
          <p className="mt-2 text-sm">{data.driveWaiting} waiting to sync / {data.driveFailures} with a sync failure</p>
          <p className={label}>{data.driveLastSuccess ? `Last successful sync ${adminDate.format(new Date(data.driveLastSuccess))}` : "No successful sync recorded yet."}</p>
        </article>
        <article className={card}>
          <h2 className="font-semibold">Backups and restore tests</h2>
          {backupFailed && <p role="status" className="mt-2 text-sm font-medium text-destructive">The latest recorded backup outcome was a failure.</p>}
          <p className={`mt-2 ${label}`}>{data.backupLastSuccess ? `Last recorded backup ${adminDate.format(new Date(data.backupLastSuccess))}` : "No successful backup recorded."}</p>
          <p className={label}>{data.restoreLastSuccess ? `Last successful restore test ${adminDate.format(new Date(data.restoreLastSuccess))}` : "No successful restore test recorded."}</p>
        </article>
        <article className={card}>
          <h2 className="font-semibold">Maintenance and incidents</h2>
          <p className={`mt-2 ${label}`}>{data.openIncidents} open incidents</p>
          {data.maintenance ? <p className="mt-1 text-sm">{data.maintenance.title} / {adminDate.format(new Date(data.maintenance.startsAt))}</p>
            : <EmptyState>No upcoming maintenance.</EmptyState>}
        </article>
        <article className={card}>
          <h2 className="font-semibold">Security and deletion</h2>
          <p className={`mt-2 ${label}`}>{data.lockedAccounts} accounts currently locked</p>
          <p className={label}>{data.pendingDeletion} deletion requests to review</p>
          <p className={label}>{data.approvedDeletion} approved requests awaiting permanent deletion</p>
        </article>
      </div>
      <section className={`${card} mt-4`}>
        <h2 className="font-semibold">Accounts by role</h2>
        <dl className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{data.roles.map((item) => <div key={item.role}>
          <dt className={`${label} capitalize`}>{item.role.replaceAll("_", " ")}</dt>
          <dd className="font-semibold">{number.format(item.accounts)}</dd>
        </div>)}</dl>
      </section>
    </>}
  </section>;
}
