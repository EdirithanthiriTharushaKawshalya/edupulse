import { EmptyState, StatusBadge } from "@edupulse/ui";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { WorkspaceHeading } from "@/components/workspace";
import { getWebActor } from "@/lib/auth/web-session";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const workspace = z.object({
  team: z.array(z.object({ marker_id: z.uuid(), name: z.string() })),
  payments: z.array(z.object({
    id: z.uuid(), name: z.string(), salary_month: z.iso.date(), paid_on: z.iso.date(), amount_cents: z.number().int().nullable(),
  })),
});
const input = z.object({
  marker: z.uuid(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  paidOn: z.iso.date(), amount: z.string().regex(/^(?:\d{1,8}(?:\.\d{1,2})?)?$/),
});
const field = "min-h-11 rounded-lg border border-border bg-card px-3";
const monthFormat = new Intl.DateTimeFormat("en-LK", { month: "long", year: "numeric", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "UTC" });
const currency = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" });

async function recordPayment(form: FormData) {
  "use server";
  const actor = await getWebActor();
  if (actor?.role !== "teacher") redirect("/login");
  const data = input.safeParse(Object.fromEntries(form));
  if (!data.success) redirect("/marker-payments?status=invalid");
  const { marker, month, paidOn, amount } = data.data;
  const result = await createAdminSupabase().rpc("record_marker_payment", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_marker: marker,
    p_month: `${month}-01`, p_paid_on: paidOn, p_amount: amount ? Math.round(Number(amount) * 100) : null,
  });
  if (result.error) redirect("/marker-payments?status=invalid");
  revalidatePath("/marker-payments");
  redirect("/marker-payments?status=saved");
}

export default async function MarkerPayments({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher" && actor.role !== "marker") redirect(`/dashboard/${actor.role}`);
  const teacher = actor.role === "teacher";
  const result = await createAdminSupabase().rpc("marker_payment_workspace", { p_user_id: actor.id, p_session_id: actor.sessionId });
  const parsed = workspace.safeParse(result.data);
  const { status } = await searchParams;
  return <section>
    <WorkspaceHeading>{teacher ? "Marker payments" : "Salary"}</WorkspaceHeading>
    {status === "saved" && <p role="status" className="mb-4"><StatusBadge tone="positive">Payment recorded</StatusBadge></p>}
    {status === "invalid" && <p role="alert" className="mb-4 text-sm text-destructive">Check the marker, amount and payment date.</p>}
    {result.error || !parsed.success ? <p role="alert">Salary records are unavailable.</p> : <>
      {teacher && (parsed.data.team.length ? <form action={recordPayment} className="mb-6 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Marker<select name="marker" className={field} required defaultValue="">
          <option value="" disabled>Select marker</option>
          {parsed.data.team.map((item) => <option key={item.marker_id} value={item.marker_id}>{item.name}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm">Salary month<input type="month" name="month" className={field} required /></label>
        <label className="grid gap-1 text-sm">Paid on<input type="date" name="paidOn" className={field} required /></label>
        <label className="grid gap-1 text-sm">Amount (LKR, optional)<input type="number" min="0.01" step="0.01" name="amount" className={field} /></label>
        <button className="web-action" data-tone="positive">Mark paid</button>
      </form> : <EmptyState className="mb-4">No markers are assigned to your batches.</EmptyState>)}
      {parsed.data.payments.length ? <ul className="divide-y divide-border rounded-xl border border-border bg-card px-4">
        {parsed.data.payments.map((payment) => <li key={payment.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-4">
          <div className="min-w-0 break-words"><p className="font-semibold">{monthFormat.format(new Date(payment.salary_month))}</p>
            {teacher && <p className="text-sm text-muted-foreground">{payment.name}</p>}</div>
          <div className="min-w-0 text-sm"><StatusBadge tone="positive">Paid</StatusBadge><p className="mt-1 text-muted-foreground">{dayFormat.format(new Date(payment.paid_on))}</p>
            {payment.amount_cents !== null && <p>{currency.format(payment.amount_cents / 100)}</p>}</div>
        </li>)}
      </ul> : <EmptyState>No salary payments recorded yet.</EmptyState>}
    </>}
  </section>;
}
