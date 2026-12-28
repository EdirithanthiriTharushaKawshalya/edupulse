import { StatusBadge, type StatusTone } from "./status";

﻿const labels = {
  PRESENT: "Present", ABSENT: "Absent", EXCUSED: "Excused", NOT_APPLICABLE: "Not enrolled / Access suspended",
} as const;

const tones: Record<keyof typeof labels, StatusTone> = { PRESENT: "positive", ABSENT: "danger", EXCUSED: "warning", NOT_APPLICABLE: "neutral" };

const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" });

export function StudentAttendance({ attendance }: { attendance?: {
  percent: number | null;
  history: { id: string; title: string; starts_at: string; status: keyof typeof labels }[];
} | null }) {
  if (!attendance?.history.length) return null;
  return (
    <details className="mt-4 rounded-xl border border-border px-4 py-2">
      <summary className="min-h-9 cursor-pointer py-2 text-sm font-semibold text-primary">
        Attendance history{attendance.percent !== null ? ` · ${attendance.percent}%` : ""}
      </summary>
      <ul className="divide-y divide-border text-sm">{attendance.history.map((record) => (
        <li key={record.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3">
          <div className="min-w-0">
            <p className="break-words font-medium">{record.title}</p>
            <p className="text-muted-foreground">{date.format(new Date(record.starts_at))}</p>
          </div>
          <StatusBadge tone={tones[record.status]}>{labels[record.status]}</StatusBadge>
        </li>
      ))}</ul>
    </details>
  );
}
