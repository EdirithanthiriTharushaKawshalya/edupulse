export type Attendance = "PRESENT" | "ABSENT" | "EXCUSED" | "NOT_APPLICABLE";

export function consecutiveAbsences(history: readonly Attendance[]) {
  let count = 0;
  for (const status of history) {
    if (status === "ABSENT") count += 1;
    if (status === "PRESENT") count = 0;
  }
  return count;
}
