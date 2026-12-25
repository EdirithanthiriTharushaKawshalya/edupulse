import { randomUUID } from "node:crypto";
import { CalendarDays } from "lucide-react";
import { redirect } from "next/navigation";
import { z } from "zod";
import { StudentAttendance } from "@edupulse/ui/components/student-attendance";
import { PaymentStanding } from "@edupulse/ui/components/payment-standing";
import { LearningMaterials } from "@edupulse/ui/components/learning-materials";
import { studentDashboardSchema } from "@edupulse/validation";
import { PaperUpload } from "@/components/auth/paper-upload";
import { PaymentForm } from "@/components/auth/payment-form";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { WorkspaceHeading } from "@/components/workspace";
import { createAdminSupabase } from "@/lib/supabase/server";

const dashboard = z.discriminatedUnion("role", [
  studentDashboardSchema,
  z.object({ role: z.literal("teacher"), records: z.array(z.object({
    id: z.uuid(), batch: z.string(), student: z.string().nullable(), cents: z.number().int(), deadline: z.string(),
  })), paymentHistory: z.array(z.object({
    id: z.uuid(), batch: z.string(), student: z.string().nullable(), cents: z.number().int(), paid_on: z.iso.date(), reference: z.string().nullable(),
  })).default([]) }),
  z.object({ role: z.literal("marker"), records: z.array(z.object({
    id: z.uuid(), code: z.string(), title: z.string(), assigned: z.string(), state: z.string(),
  })) }),
  z.object({ role: z.literal("technical_admin"), records: z.array(z.object({ role: z.string(), accounts: z.number().int() })) }),
]);

const title = {
  student: "Your study workspace",
  teacher: "Teaching workspace",
  marker: "Assigned scripts",
  technical_admin: "Technical administration",
};

const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" });
const amount = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" });

export default async function DashboardPage({ params }: { params: Promise<{ role: string }> }) {
  const actor = await requireWorkspaceActor();
  if ((await params).role !== actor.role) redirect(`/dashboard/${actor.role}`);

  const admin = createAdminSupabase();
  const scope = { p_user_id: actor.id, p_session_id: actor.sessionId };
  const response = await admin.rpc("web_dashboard", scope);
  const data = dashboard.safeParse(response.data);
  const content = !response.error && data.success && data.data.role === actor.role ? data.data : null;

  return (
    <>
      <WorkspaceHeading featured={actor.role === "student"}>{title[actor.role]}</WorkspaceHeading>
      {!content && <p role="alert" className={panel}>The workspace could not be loaded. Try again or contact your administrator.</p>}
      {content?.role === "student" && (
        <div className="grid gap-4">
          {!content.records.length && <p className={panel}>You have no batch enrolments yet.</p>}
          {content.records.map(({ id, title: name, overview, nextClass, lessons, recordings, payments, attendance, classHistory }) => (
            <section key={id} className={panel}>
              <h2 className="text-xl font-bold tracking-tight text-[#102039]">{name}</h2>
              {overview.access === "RESTRICTED" && <p className="mt-2 text-sm">Protected work is restricted. Contact your teacher about access.</p>}
              {nextClass && <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-[#edf4fb] px-3 py-2.5 text-sm text-[#1a456c]"><CalendarDays size={17} aria-hidden />
                {nextClass.isLive ? "Class in progress" : "Next class"}: {nextClass.title} · {date.format(new Date(nextClass.startsAt))}{" "}
                {nextClass.url && <a className="font-medium text-primary underline" href={nextClass.url} target="_blank" rel="noreferrer">Join Zoom</a>}
              </p>}
              <PaymentStanding payments={payments} />
              <StudentAttendance attendance={attendance} />
              <LearningMaterials lessons={lessons} recordings={recordings} classHistory={classHistory} />
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="min-w-0 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold text-[#102039]">Current papers</h3>
                  <ul className="mt-2 divide-y divide-slate-100 text-sm **:[li]:py-2">{overview.papers.map((paper) => (
                    <li key={paper.id}>{paper.title} <span className="text-muted-foreground">Due {date.format(new Date(paper.deadlineAt))}</span><PaperUpload assignmentId={paper.assignmentId} /></li>
                  ))}</ul>
                  {!overview.papers.length && <p className="text-sm text-muted-foreground">No current papers.</p>}
                </div>
                <div className="min-w-0 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold text-[#102039]">Released results</h3>
                  <ul className="mt-2 divide-y divide-slate-100 text-sm **:[li]:py-2">{overview.releasedResults.map((result) => (
                    <li key={result.id}>{result.title} <strong>{Math.round(100 * result.earnedHundredths / result.availableHundredths)}%</strong></li>
                  ))}</ul>
                  {!overview.releasedResults.length && <p className="text-sm text-muted-foreground">No released results.</p>}
                </div>
              </div>
            </section>
          ))}
        </div>
      )}
      {content?.role === "teacher" && <section>
        <h2 className="mb-4 text-xl font-semibold">Outstanding payments</h2>
        {!content.records.length && <p className={panel}>No outstanding payments in your assigned batches.</p>}
        <ul className="grid gap-4 md:grid-cols-2">{content.records.map((item) => <li key={item.id} className={panel}>
          <h3 className="break-all font-semibold">{item.student ?? "Student account"}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{item.batch} · Due {date.format(new Date(item.deadline))}</p>
          <p className="mt-2 font-medium">{amount.format(item.cents / 100)}</p>
          <PaymentForm id={item.id} cents={item.cents} requestId={randomUUID()} />
        </li>)}</ul>
        <section className="mt-8">
          <h2 className="mb-4 text-xl font-semibold">Recent payment history</h2>
          {content.paymentHistory.length ? (
            <ul className="divide-y divide-border rounded-2xl border border-border bg-white px-5">
              {content.paymentHistory.map((payment) => (
                <li key={payment.id} className="flex flex-wrap justify-between gap-x-4 gap-y-2 py-4 text-sm">
                  <div>
                    <p className="break-all font-medium">{payment.student ?? "Student account"}</p>
                    <p className="text-muted-foreground">{payment.batch}{payment.reference ? ` · ${payment.reference}` : ""}</p>
                  </div>
                  <div>
                    <p className="font-semibold">{amount.format(payment.cents / 100)}</p>
                    <p className="text-muted-foreground">{date.format(new Date(payment.paid_on))}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className={panel}>No payments have been recorded for your batches.</p>}
        </section>
      </section>}
      {content?.role === "marker" && (
        <section aria-label="Anonymous marking queue">
          {!content.records.length && <p className={panel}>No active scripts are assigned to you.</p>}
          <ul className="grid gap-4 sm:grid-cols-2">{content.records.map((script) => <li key={script.id} className={panel}>
            <h2 className="font-semibold">{script.code}</h2><p className="mt-2">{script.title}</p>
            <p className="text-sm text-muted-foreground">{script.state} · Assigned {date.format(new Date(script.assigned))}</p>
          </li>)}</ul>
        </section>
      )}
      {content?.role === "technical_admin" && (
        <section><h2 className="mb-4 text-xl font-semibold">Account assignments by role</h2>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{content.records.map((item) => <div key={item.role} className={panel}>
            <dt className="capitalize text-muted-foreground">{item.role.replaceAll("_", " ")}</dt>
            <dd className="mt-2 text-2xl font-semibold">{item.accounts}</dd>
          </div>)}</dl>
        </section>
      )}
    </>
  );
}
