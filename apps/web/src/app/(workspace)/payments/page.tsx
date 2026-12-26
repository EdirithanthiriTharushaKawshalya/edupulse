import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { studentDashboardSchema } from "@edupulse/validation";
import { PaymentForm } from "@/components/auth/payment-form";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const person = {
  id: z.uuid(), batch: z.string(), student: z.string().nullable(), cents: z.number().int(),
};
const teacherPayments = z.object({
  role: z.literal("teacher"),
  records: z.array(z.object({ ...person, deadline: z.iso.datetime({ offset: true }) })),
  paymentHistory: z.array(z.object({ ...person, paid_on: z.iso.date(), reference: z.string().nullable() })).optional(),
});

const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" });
const amount = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" });
const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

function studentPaymentStatus(payment: { paid_on: string | null; due_at: string; grace_ends_at: string }, now: number) {
  if (payment.paid_on) return "Paid";
  if (now >= Date.parse(payment.grace_ends_at)) return "Overdue";
  if (now >= Date.parse(payment.due_at)) return "In grace period";
  return "Upcoming";
}

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher" && actor.role !== "student") redirect(`/dashboard/${actor.role}`);

  const history = (await searchParams).view === "history";
  const response = await createAdminSupabase().rpc("web_dashboard", {
    p_user_id: actor.id, p_session_id: actor.sessionId,
  });
  if (actor.role === "student") {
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
  const result = teacherPayments.safeParse(response.data);

  return (
    <section>
      <WorkspaceHeading>Payments</WorkspaceHeading>
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-border" aria-label="Payment views">
        {[{ label: "Outstanding", href: "/payments", current: !history },
          { label: "History", href: "/payments?view=history", current: history }].map(({ label, href, current }) => (
          <Link key={href} href={href} aria-current={current ? "page" : undefined}
            className={`inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring ${current ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-primary"}`}>
            {label}
          </Link>
        ))}
      </nav>

      {response.error || !result.success ? <p className={panel} role="alert">Payments are unavailable. Try refreshing this page.</p>
        : history ? (
          <section aria-labelledby="payment-history-heading">
            <h2 id="payment-history-heading" className="mb-4 text-xl font-semibold">Recent payment history</h2>
            {result.data.paymentHistory === undefined ? (
              <p className={panel} role="alert">Payment history is unavailable on this database.</p>
            ) : result.data.paymentHistory.length ? (
              <ul className="divide-y divide-border rounded-2xl border border-border bg-white px-5">
                {result.data.paymentHistory.map((payment) => (
                  <li key={payment.id} className="flex flex-wrap justify-between gap-x-4 gap-y-2 py-4 text-sm">
                    <div className="min-w-0">
                      <p className="break-all font-medium">{payment.student ?? "Student account"}</p>
                      <p className="text-muted-foreground">{payment.batch}{payment.reference ? ` · ${payment.reference}` : ""}</p>
                    </div>
                    <div>
                      <p className="font-semibold">{amount.format(payment.cents / 100)}</p>
                      <time className="text-muted-foreground" dateTime={payment.paid_on}>{date.format(new Date(payment.paid_on))}</time>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className={panel}>No payments have been recorded for your batches.</p>}
          </section>
        ) : (
          <section aria-labelledby="outstanding-payments-heading">
            <h2 id="outstanding-payments-heading" className="mb-4 text-xl font-semibold">Outstanding payments</h2>
            {result.data.records.length ? (
              <ul className="grid gap-4 xl:grid-cols-2">{result.data.records.map((item) => (
                <li key={item.id} className={panel}>
                  <h3 className="break-all font-semibold">{item.student ?? "Student account"}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{item.batch} · Due {date.format(new Date(item.deadline))}</p>
                  <p className="mt-2 font-medium">{amount.format(item.cents / 100)}</p>
                  <PaymentForm id={item.id} cents={item.cents} requestId={randomUUID()} />
                </li>
              ))}</ul>
            ) : <p className={panel}>No outstanding payments in your assigned batches.</p>}
          </section>
        )}
    </section>
  );
}
