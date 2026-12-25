const lateWindowMs = 24 * 60 * 60 * 1000;

export function submissionWindow(now: Date, opensAt: Date, deadline: Date) {
  const current = now.getTime();
  const opens = opensAt.getTime();
  const due = deadline.getTime();
  if (![current, opens, due].every(Number.isFinite) || opens > due) {
    throw new Error("Invalid examination schedule.");
  }
  if (current < opens) return "NOT_OPEN";
  if (current <= due) return "ON_TIME";
  if (current < due + lateWindowMs) return "LATE";
  return "CLOSED";
}
