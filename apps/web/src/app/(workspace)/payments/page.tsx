import { EmptyState, FilterBar, FilterInput, FilterSelect, PaymentStatus, StatusBadge } from "@edupulse/ui";
import { PaymentList } from "@edupulse/ui/components/payment-standing";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { studentDashboardSchema } from "@edupulse/validation";
import { PaymentForm } from "@/components/auth/payment-form";
import { ResponsiveTable } from "@/components/responsive-table";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

import { getTeacherBatches } from "@/features/batches/server/teacher-batches";

const register = z.array(z.object({
  id: z.uuid(), batch: z.string(), student: z.string().nullable(), cents: z.number().int(),
  due_at: z.iso.datetime({ offset: true }), grace_ends_at: z.iso.datetime({ offset: true }),
  paid_on: z.iso.date().nullable(),
}));

const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" });
const amount = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" });
const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ batch?: string; month?: string; status?: string; page?: string; grade?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher" && actor.role !== "student") redirect(`/dashboard/${actor.role}`);

  if (actor.role === "student") {
    const response = await createAdminSupabase().rpc("web_dashboard", {
      p_user_id: actor.id, p_session_id: actor.sessionId,
    });
    const result = studentDashboardSchema.safeParse(response.data);
    return (
      <section>
        <WorkspaceHeading>Payments</WorkspaceHeading>
        {response.error || !result.success ? <p className={panel} role="alert">Your payments are unavailable.</p> : (
          <div className="grid gap-4">
            {!result.data.records.length && <EmptyState>You have no batch enrolments yet.</EmptyState>}
            {result.data.records.map((batch) => <section key={batch.id} className={panel}>
              <h2 className="text-xl font-semibold">{batch.title}</h2>
              {batch.overview.access === "RESTRICTED" && <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge tone="danger">Learning access restricted</StatusBadge>
                <p className="text-sm text-muted-foreground">Contact your teacher about your payment.</p>
              </div>}
              <PaymentList payments={batch.payments} />
            </section>)}
          </div>
        )}
      </section>
    );
  }
  const params = await searchParams;
  const grade = z.coerce.number().int().min(1).max(13).safeParse(params.grade).data;
  const batch = z.uuid().safeParse(params.batch).data ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month ?? "") ? params.month! : "";
  const status = params.status === "paid" || params.status === "unpaid" ? params.status : "";
  const page = z.coerce.number().int().min(1).max(1000).safeParse(params.page).data ?? 1;
  const [batches, response] = await Promise.all([
    getTeacherBatches(actor),
    createAdminSupabase().rpc("teacher_payment_register", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_batch: batch || null,
      p_month: month ? `${month}-01` : null, p_paid: status ? status === "paid" : null, p_offset: (page - 1) * 25, p_grade: grade ?? null,
    }),
  ]);
  const result = register.safeParse(response.data);
  const now = new Date().getTime();
  const pageLink = (value: number) => `/payments?${new URLSearchParams({ batch, month, status, grade: grade?.toString() ?? "", page: String(value) })}`;
  return <section>
    <WorkspaceHeading>Payments</WorkspaceHeading>
    <FilterBar action="/payments" aria-label="Filter payments" className="mb-5"
      reset={(batch || month || status || grade) ? <Link href="/payments" className="filter-bar-clear">Clear</Link> : undefined}>
      <FilterSelect label="Grade" name="grade" defaultValue={grade ?? ""}>
        <option value="">All grades</option>
        {Array.from(new Set([10, 11, ...(batches ?? []).flatMap((item) => item.grade ? [item.grade] : [])])).sort((a,b) => a-b)
          .map((value) => <option key={value} value={value}>Grade {value}</option>)}
      </FilterSelect>
      <FilterSelect label="Batch" name="batch" defaultValue={batch}>
        <option value="">All batches</option>
        {batches?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </FilterSelect>
      <FilterInput label="Billing month" name="month" type="month" defaultValue={month} />
      <FilterSelect label="Status" name="status" defaultValue={status}>
        <option value="">All statuses</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option>
      </FilterSelect>
    </FilterBar>
    {response.error || !result.success ? <p role="alert">Payments are unavailable.</p> : result.data.length ? (
      <ResponsiveTable label="Payment records" columns={[
        { label: "Student" }, { label: "Batch" }, { label: "Due date" }, { label: "Amount" },
        { label: "Status" }, { label: "Payment", fullWidthOnPhone: true },
      ]} rows={result.data.slice(0, 25).map((item) => ({
        id: item.id,
        cells: [
          item.student ?? "Student account",
          item.batch,
          date.format(new Date(item.due_at)),
          amount.format(item.cents / 100),
          <PaymentStatus key="status" payment={item} now={now} />,
          item.paid_on ? date.format(new Date(item.paid_on)) : (
            <details key="payment">
              <summary className="cursor-pointer font-medium text-emerald-800">Record payment</summary>
              <PaymentForm id={item.id} cents={item.cents} requestId={randomUUID()} />
            </details>
          ),
        ],
      }))} />
    ) : <EmptyState>No payments match these filters.</EmptyState>}
    {result.success && (page > 1 || result.data.length > 25) && <nav aria-label="Payment pages" className="mt-4 flex flex-wrap items-center gap-2">
      {page > 1 && <Link className="web-action" href={pageLink(page - 1)}>Previous</Link>}
      {result.data.length > 25 && <Link className="web-action" href={pageLink(page + 1)}>Next</Link>}
    </nav>}
  </section>;
}
