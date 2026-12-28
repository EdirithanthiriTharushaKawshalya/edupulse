import type { ReactNode } from "react";
import { cn } from "../lib/utils";

export type StatusTone = "neutral" | "positive" | "warning" | "danger";

export function StatusBadge({ children, tone = "neutral", className }: {
  children: ReactNode;
  tone?: StatusTone;
  className?: string;
}) {
  return <span className={cn("status-badge", className)} data-tone={tone}>{children}</span>;
}

export function EmptyState({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("empty-state", className)}>
    <span aria-hidden="true" className="empty-state-icon" />
    <div className="min-w-0 break-words">{children}</div>
  </div>;
}

export function PaymentStatus({ payment, now }: {
  payment: { paid_on: string | null; due_at: string; grace_ends_at: string };
  now: number;
}) {
  if (payment.paid_on) return <StatusBadge tone="positive">Paid</StatusBadge>;
  if (now >= Date.parse(payment.grace_ends_at)) return <StatusBadge tone="danger">Overdue</StatusBadge>;
  if (now >= Date.parse(payment.due_at)) return <StatusBadge tone="warning">In grace period</StatusBadge>;
  return <StatusBadge>Upcoming</StatusBadge>;
}

export function ClassStatus({ state, linkShared }: {
  state: "UPCOMING" | "LIVE" | "FINISHED" | "CANCELLED";
  linkShared?: boolean;
}) {
  if (state === "CANCELLED") return <StatusBadge tone="danger">Cancelled</StatusBadge>;
  if (state === "LIVE") return <StatusBadge tone="positive">In progress</StatusBadge>;
  if (state === "FINISHED") return <StatusBadge>Finished</StatusBadge>;
  if (linkShared === false) return <StatusBadge tone="warning">Needs Zoom link</StatusBadge>;
  if (linkShared) return <StatusBadge tone="positive">Link shared</StatusBadge>;
  return <StatusBadge>Upcoming</StatusBadge>;
}

export function GroupSubmissionStatus({ state }: {
  state: "PENDING_VERIFICATION" | "FINALIZED" | "REJECTED_FINAL";
}) {
  return <div className="mt-3 grid justify-items-start gap-1">
    {state === "PENDING_VERIFICATION" ? <StatusBadge tone="warning">PDF uploaded ? Awaiting verification</StatusBadge>
      : state === "REJECTED_FINAL" ? <StatusBadge tone="danger">PDF failed verification</StatusBadge>
        : <StatusBadge tone="positive">Submission finalized</StatusBadge>}
    {state !== "FINALIZED" && <p className="text-sm text-muted-foreground">
      {state === "REJECTED_FINAL" ? "This upload cannot be replaced. Contact your teacher." : "Your PDF cannot be replaced."}
    </p>}
  </div>;
}
