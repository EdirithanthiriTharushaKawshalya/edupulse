import writeXlsx, { type Row, type Sheet, type FileContent } from "write-excel-file/node";
import { z } from "zod";

const id = z.uuid();
const time = z.iso.datetime({ offset: true });
const date = z.iso.date();
const cents = z.number().int().nonnegative();
const text = z.string().nullable();

export const completedBatch = z.object({
  name: z.string(), startsOn: date, endsOn: date,
  students: z.array(z.object({ id, name: text, email: text, plan: z.string(), status: z.string(), enrolled: time })),
  payments: z.array(z.object({ student: id, installment: z.number().int(), expected: cents, due: time,
    paid: cents.nullable(), paidOn: date.nullable(), reference: text, note: text })),
  results: z.array(z.object({ student: id, paper: z.string(), version: z.number().int(), score: cents,
    available: cents.positive(), released: time.nullable(), feedback: text })),
  attendance: z.array(z.object({ student: id, class: z.string(), starts: time, status: z.string() })),
  papers: z.array(z.object({ title: z.string(), release: time, deadline: time, lateUntil: time, status: z.string() })).optional(),
  submissions: z.array(z.object({ student: id, paper: z.string(), version: z.number().int(),
    accepted: time, eligibility: z.string(), current: z.boolean() })).optional(),
  classes: z.array(z.object({ title: z.string(), starts: time, cancelled: time.nullable(),
    recordingTitle: text, recordingExpiry: time.nullable() })).optional(),
  videos: z.array(z.object({ title: z.string(), month: date, archived: time.nullable() })).optional(),
  packages: z.array(z.object({ student: id, title: z.string(), assigned: time, due: time, completed: time.nullable() })),
});

function table(sheet: string, rows: (string | number | null)[][], widths: number[]): Sheet<FileContent> {
  const data: Row[] = rows.map((row, index) => row.map((value) => index === 0 ? {
    value: String(value), type: String, fontWeight: "bold", color: "#ffffff", backgroundColor: "#102039",
  } : typeof value === "string" ? { value, type: String } : value));
  return { sheet, data, stickyRowsCount: 1, columns: widths.map((width) => ({ width })) };
}

export function buildCompletedBatchWorkbook(report: z.infer<typeof completedBatch>) {
  const students = new Map(report.students.map((student) => [student.id, student]));
  const label = (id: string) => students.get(id)?.name || students.get(id)?.email || id;
  const expected = report.payments.reduce((total, payment) => total + payment.expected, 0);
  const paid = report.payments.reduce((total, payment) => total + (payment.paid ?? 0), 0);
  return writeXlsx([
    table("Summary", [
      ["Measure", "Value"], ["Batch", report.name], ["Course started", report.startsOn], ["Course ended", report.endsOn],
      ["Students enrolled", report.students.length], ["Payment obligations (LKR)", expected / 100],
      ["Verified payments (LKR)", paid / 100], ["Outstanding (LKR)", (expected - paid) / 100],
      ["Recorded result versions", report.results.length],
    ], [32, 44]),
    table("Students", [
      ["Enrollment ID", "Student name", "Account email", "Plan", "Enrollment status", "Enrolled"],
      ...report.students.map((student) => [student.id, student.name, student.email, student.plan, student.status, student.enrolled]),
    ], [39, 29, 38, 22, 22, 30]),
    table("Payments", [
      ["Enrollment ID", "Student", "Installment", "Expected (LKR)", "Due", "Paid (LKR)", "Paid on", "Reference", "Note"],
      ...report.payments.map((item) => [item.student, label(item.student), item.installment, item.expected / 100,
        item.due, item.paid === null ? null : item.paid / 100, item.paidOn, item.reference, item.note]),
    ], [39, 29, 14, 19, 30, 17, 15, 25, 40]),
    table("Results and feedback", [
      ["Enrollment ID", "Student", "Paper", "Version", "Mark", "Available", "Released at", "Feedback"],
      ...report.results.map((item) => [item.student, label(item.student), item.paper, item.version, item.score / 100,
        item.available / 100, item.released, item.feedback]),
    ], [39, 29, 36, 12, 12, 14, 30, 45]),
    table("Attendance", [
      ["Enrollment ID", "Student", "Class", "Start time", "Status"],
      ...report.attendance.map((item) => [item.student, label(item.student), item.class, item.starts, item.status]),
    ], [39, 29, 32, 30, 24]),
    table("Papers", [
      ["Paper", "Released", "Deadline", "Late deadline", "Status"],
      ...(report.papers ?? []).map((item) => [item.title, item.release, item.deadline, item.lateUntil, item.status]),
    ], [40, 30, 30, 30, 18]),
    table("Submissions", [
      ["Enrollment ID", "Student", "Paper", "Version", "Accepted", "Eligibility", "Current"],
      ...(report.submissions ?? []).map((item) => [item.student, label(item.student), item.paper, item.version,
        item.accepted, item.eligibility, item.current ? "Yes" : "No"]),
    ], [39, 29, 36, 12, 30, 18, 12]),
    table("Classes", [
      ["Class", "Start time", "Cancelled at", "Recording title", "Recording expiry"],
      ...(report.classes ?? []).map((item) => [item.title, item.starts, item.cancelled, item.recordingTitle, item.recordingExpiry]),
    ], [36, 30, 30, 36, 30]),
    table("Drive lessons", [
      ["Lesson", "Billing month", "Archived at"],
      ...(report.videos ?? []).map((item) => [item.title, item.month.slice(0, 7), item.archived]),
    ], [40, 18, 30]),
    table("Learning packages", [
      ["Enrollment ID", "Student", "Package", "Assigned", "Due", "Completed"],
      ...report.packages.map((item) => [item.student, label(item.student), item.title, item.assigned, item.due, item.completed]),
    ], [39, 29, 35, 30, 30, 30]),
  ]).toBuffer();
}
