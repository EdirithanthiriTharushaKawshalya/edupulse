import { EmptyState, GroupSubmissionStatus, StatusBadge } from "@edupulse/ui";
import { LearningMaterials } from "@edupulse/ui/components/learning-materials";
import { PaymentList } from "@edupulse/ui/components/payment-standing";
import { StudentAttendance } from "@edupulse/ui/components/student-attendance";
import type { studentDashboardSchema } from "@edupulse/validation";
import { ArrowUpRight, CalendarDays } from "lucide-react";
import Link from "next/link";
import type { z } from "zod";
import { PaperUpload } from "@/components/auth/paper-upload";

type Batch = z.infer<typeof studentDashboardSchema>["records"][number];
const card = "min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" });
const dateTime = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

export function StudentDashboardContent({ batches }: { batches: Batch[] }) {
  const now = new Date().getTime();
  if (!batches.length) return <EmptyState>You have no batch enrolments yet.</EmptyState>;

  return <div className="grid gap-7">
    {batches.map((batch) => <section key={batch.id} aria-labelledby={`study-batch-${batch.id}`} className="grid min-w-0 gap-3">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 id={`study-batch-${batch.id}`} className="min-w-0 break-words text-xl font-semibold tracking-tight">{batch.title}</h2>
        {batch.overview.access === "RESTRICTED" && <StatusBadge tone="danger">Learning access restricted</StatusBadge>}
      </header>
      {batch.overview.access === "RESTRICTED" && <p className="text-sm text-muted-foreground">Contact your teacher about access.</p>}
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Current papers</h3>
              <Link href="/papers" className="web-action">View papers</Link>
            </div>
            {batch.overview.papers.length ? <ul className="mt-3 divide-y divide-border">
              {batch.overview.papers.map((paper) => <li className="min-w-0 py-3 first:pt-0 last:pb-0" key={paper.id}>
                <p className="break-words font-medium">{paper.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">Due <time dateTime={paper.deadlineAt}>{date.format(new Date(paper.deadlineAt))}</time></p>
                {paper.groupSubmissionState && paper.groupSubmissionState !== "OPEN"
                  ? <GroupSubmissionStatus state={paper.groupSubmissionState} />
                  : Date.parse(paper.groupSubmissionState === "OPEN" ? paper.deadlineAt : paper.lateUntil) <= now
                    ? <p className="mt-3 text-sm text-muted-foreground">The submission deadline has passed.</p>
                    : <PaperUpload assignmentId={paper.assignmentId} finalOnUpload={paper.groupSubmissionState === "OPEN"}
                      closesAt={paper.groupSubmissionState === "OPEN" ? paper.deadlineAt : paper.lateUntil} />}
              </li>)}
            </ul> : <EmptyState className="mt-3">No current papers.</EmptyState>}
          </section>
          <section className={card}>
            <h3 className="font-semibold">Released results</h3>
            {batch.overview.releasedResults.length ? <ul className="mt-2 divide-y divide-border">
              {batch.overview.releasedResults.map((result) => <li className="flex items-center justify-between gap-3 py-2 text-sm" key={result.id}>
                <span className="min-w-0 break-words">{result.title}</span>
                <strong className="shrink-0 tabular-nums">{Math.round(100 * result.earnedHundredths / result.availableHundredths)}%</strong>
              </li>)}
            </ul> : <EmptyState className="mt-3">No released results.</EmptyState>}
          </section>
        </div>
        <div className="grid min-w-0 gap-4">
          <section className={card}>
            <div className="flex flex-wrap items-center gap-2">
              <CalendarDays size={17} aria-hidden />
              <h3 className="font-semibold">Next class</h3>
              {batch.nextClass?.isLive && <StatusBadge tone="positive">In progress</StatusBadge>}
            </div>
            {batch.nextClass ? <>
              <p className="mt-3 break-words font-medium">{batch.nextClass.title}</p>
              <time dateTime={batch.nextClass.startsAt} className="mt-1 block text-sm text-muted-foreground">{dateTime.format(new Date(batch.nextClass.startsAt))}</time>
              {batch.nextClass.url && <a className="web-action mt-3" data-tone="positive" href={batch.nextClass.url} target="_blank" rel="noreferrer">
                Join Zoom <ArrowUpRight size={16} aria-hidden />
              </a>}
            </> : <EmptyState className="mt-3">No upcoming class for this batch.</EmptyState>}
            <StudentAttendance attendance={batch.attendance} />
          </section>
          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Payments</h3>
              <Link href="/payments" className="web-action">View payments</Link>
            </div>
            <PaymentList payments={batch.payments} />
          </section>
        </div>
      </div>
      {(batch.driveLessons.length > 0 || batch.lessons.length > 0 || batch.recordings.some(({ url }) => url) || batch.classHistory.length > 0) &&
        <div className={card}>
          <LearningMaterials className="" inlineDrive driveLessons={batch.driveLessons} lessons={batch.lessons}
            recordings={batch.recordings} classHistory={batch.classHistory} />
        </div>}
    </section>)}
  </div>;
}
