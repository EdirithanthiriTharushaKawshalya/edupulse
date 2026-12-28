import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { studentDashboardSchema } from "@edupulse/validation";
import { PaymentForm } from "@/components/auth/payment-form";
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

function studentPaymentStatus(payment: { paid_on: string | null; due_at: string; grace_ends_at: string }, now: number) {
  if (payment.paid_on) return "Paid";
  if (now >= Date.parse(payment.grace_ends_at)) return "Overdue";
  if (now >= Date.parse(payment.due_at)) return "In grace period";
  return "Upcoming";
}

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
            {!result.data.records.length && <p className={panel}>You have no batch enrolments yet.</p>}
            {result.data.records.map((batch) => <section key={batch.id} className={panel}>
              <h2 className="text-xl font-semibold">{batch.title}</h2>
              {batch.overview.access === "RESTRICTED" && <p className="mt-2 text-sm text-destructive">Learning access is restricted for this batch. Contact your teacher about your payment.</p>}
              {batch.payments.length ? <ul className="mt-3 divide-y divide-border">{batch.payments.map((payment) => (
                <li key={payment.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                  <div><p className="font-semibold">Installment {payment.installment} · {amount.format(payment.cents / 100)}</p>
                    <p className="text-muted-foreground">{payment.paid_on ? `Paid ${date.format(new Date(payment.paid_on))}`
                      : `Due ${date.format(new Date(payment.due_at))} · Grace through ${date.format(new Date(payment.grace_ends_at))}`}</p></div>
                  <p className="font-medium">{studentPaymentStatus(payment, new Date().getTime())}</p>
                </li>
              ))}</ul> : <p className="mt-2 text-sm text-muted-foreground">No installments are recorded for this batch.</p>}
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
  const field = "min-h-11 rounded-lg border border-border bg-card px-3";
  const now = new Date().getTime();
  const pageLink = (value: number) => `/payments?${new URLSearchParams({ batch, month, status, grade: grade?.toString() ?? "", page: String(value) })}`;
  return <section>
    <WorkspaceHeading>Payments</WorkspaceHeading>
    <form action="/payments" className="mb-5 flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm font-medium">Grade<select name="grade" className={field} defaultValue={grade ?? ""}>
        <option value="">All grades</option>
        {Array.from(new Set([10, 11, ...(batches ?? []).flatMap((item) => item.grade ? [item.grade] : [])])).sort((a,b) => a-b)
          .map((value) => <option key={value} value={value}>Grade {value}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm font-medium">Batch<select name="batch" className={field} defaultValue={batch}>
        <option value="">All batches</option>
        {batches?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm font-medium">Billing month<input name="month" type="month" defaultValue={month} className={field} /></label>
      <label className="grid gap-1 text-sm font-medium">Status<select name="status" className={field} defaultValue={status}>
        <option value="">All statuses</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option>
      </select></label>
      <button className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Apply filters</button>
      {(batch || month || status || grade) && <Link href="/payments" className="py-3 text-sm font-medium text-primary underline">Clear</Link>}
    </form>
    {response.error || !result.success ? <p role="alert">Payments are unavailable.</p> : result.data.length ? (
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted">
            <tr>{["Student", "Batch", "Due date", "Amount", "Status", "Payment"].map((label) => <th scope="col" key={label} className="px-4 py-3">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-border">{result.data.slice(0,25).map((item) => {
            const label = studentPaymentStatus(item, now);
            const color = label === "Paid" ? "bg-emerald-100 text-emerald-900" :
              label === "Overdue" ? "bg-red-100 text-red-900" :
              label === "In grace period" ? "bg-amber-100 text-amber-950" : "bg-slate-100 text-slate-800";
            return <tr key={item.id}>
              <th scope="row" className="px-4 py-3 font-medium">{item.student ?? "Student account"}</th>
              <td className="px-4 py-3">{item.batch}</td>
              <td className="whitespace-nowrap px-4 py-3">{date.format(new Date(item.due_at))}</td>
              <td className="whitespace-nowrap px-4 py-3">{amount.format(item.cents/100)}</td>
              <td className="whitespace-nowrap px-4 py-3"><span className={`rounded-full px-2 py-1 font-medium ${color}`}>{label}</span></td>
              <td className="min-w-40 px-4 py-3">{item.paid_on ? date.format(new Date(item.paid_on)) : (
                <details><summary className="cursor-pointer font-medium text-emerald-800">Record payment</summary>
                  <PaymentForm id={item.id} cents={item.cents} requestId={randomUUID()} />
                </details>
              )}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    ) : <p className={panel}>No payments match these filters.</p>}
    {result.success && (page > 1 || result.data.length > 25) && <nav aria-label="Payment pages" className="mt-4 flex gap-4">
      {page > 1 && <Link href={pageLink(page-1)}>Previous</Link>}
      {result.data.length > 25 && <Link href={pageLink(page+1)}>Next</Link>}
    </nav>}
  </section>;
}
