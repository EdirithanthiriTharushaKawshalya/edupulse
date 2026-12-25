const currency = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" });
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" });

export function PaymentStanding({ payments }: { payments: {
  id: string; installment: number; cents: number; due_at: string; grace_ends_at: string; paid_on: string | null;
}[] }) {
  if (!payments.length) return null;
  return (
    <details className="mt-4 rounded-xl border border-border px-4 py-2">
      <summary className="min-h-9 cursor-pointer py-2 text-sm font-semibold text-primary">Payment history and due dates</summary>
      <ul className="divide-y divide-border text-sm">{payments.map((payment) => (
        <li key={payment.id} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto]">
          <p>Installment {payment.installment} · {currency.format(payment.cents / 100)}</p>
          <p className="text-muted-foreground">
            {payment.paid_on ? `Paid ${date.format(new Date(payment.paid_on))}`
              : `Due ${date.format(new Date(payment.due_at))} · grace through ${date.format(new Date(payment.grace_ends_at))}`}
          </p>
        </li>
      ))}</ul>
    </details>
  );
}
