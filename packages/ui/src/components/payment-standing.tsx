import { EmptyState, PaymentStatus } from "./status";

const currency = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" });
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" });

export type PaymentInstallment = {
  id: string;
  installment: number;
  cents: number;
  due_at: string;
  grace_ends_at: string;
  paid_on: string | null;
};

export function PaymentList({ payments }: { payments: PaymentInstallment[] }) {
  const now = new Date().getTime();
  if (!payments.length) return <EmptyState className="mt-3">No installments are recorded for this batch.</EmptyState>;
  return <ul className="divide-y divide-border text-sm">
    {payments.map((payment) => <li key={payment.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-3">
      <div className="min-w-0">
        <p className="font-medium">Installment {payment.installment} · {currency.format(payment.cents / 100)}</p>
        <p className="mt-1 text-muted-foreground">
          {payment.paid_on ? date.format(new Date(payment.paid_on))
            : `Due ${date.format(new Date(payment.due_at))} · grace through ${date.format(new Date(payment.grace_ends_at))}`}
        </p>
      </div>
      <PaymentStatus payment={payment} now={now} />
    </li>)}
  </ul>;
}

export function PaymentStanding({ payments }: { payments: PaymentInstallment[] }) {
  if (!payments.length) return null;
  return <details className="mt-4 rounded-xl border border-border px-4 py-2">
    <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-primary">Payment history and due dates</summary>
    <PaymentList payments={payments} />
  </details>;
}
