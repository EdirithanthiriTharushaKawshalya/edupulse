import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CreateBatchForm, ScheduleClassForm } from "@/components/auth/teaching-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { getTeacherBatches } from "@/features/batches/server/teacher-batches";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";

const dateTime = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
const localTime = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo",
});
const stateLabels = { UPCOMING: "Upcoming", LIVE: "In progress", FINISHED: "Finished", CANCELLED: "Cancelled" };
const localDate = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Colombo" });

export default async function Teaching() {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const batches = await getTeacherBatches(actor);

  return <section>
    <WorkspaceHeading>Batches and classes</WorkspaceHeading>
    {!batches ? <p role="alert">The batch list is unavailable.</p> : (
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <section className="grid gap-4" aria-label="Assigned batches">
          {!batches.length && <p>You have no assigned batches yet. Create a batch to plan its classes.</p>}
          {batches.map((batch) => (
            <article key={batch.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h2 className="break-words text-xl font-semibold">{batch.name}</h2>
              <p className="text-sm text-muted-foreground">{batch.students} active students · {batch.medium === "si" ? "Sinhala" : "English"}</p>
              <p className="mt-1 text-sm">{batch.startsOn} to {batch.endsOn}</p>
              {batch.endsOn < localDate.format(new Date()) && <a href={`/teaching/export/${batch.id}`} download
                className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Download Excel report</a>}
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-semibold text-primary">Edit batch</summary>
                <div className="mt-3 max-w-md"><CreateBatchForm id={batch.id} existing={batch} /></div>
              </details>
              <div className="mt-5 border-t border-border pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">Classes</h3>
                  <Link href={`/zoom?batch=${batch.id}`} className="py-2 text-sm font-medium text-primary underline">Zoom for this batch</Link>
                </div>
                <details className="mt-2 rounded-xl border border-border p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-primary">Add a class</summary>
                  <ScheduleClassForm id={randomUUID()} batchId={batch.id} />
                </details>
                {batch.classes.length ? <ul className="mt-3 divide-y divide-border">
                  {batch.classes.map((item) => (
                    <li key={item.id} className="py-3">
                      <p className="font-medium">{item.title}</p>
                      <p className="text-sm text-muted-foreground">{dateTime.format(new Date(item.starts_at))} · {stateLabels[item.state]}</p>
                      {item.state === "UPCOMING" && <details className="mt-2">
                        <summary className="cursor-pointer text-sm font-semibold text-primary">Edit class</summary>
                        <ScheduleClassForm id={item.id} batchId={batch.id} existing={{
                          title: item.title, startsLocal: localTime.format(new Date(item.starts_at)).replace(" ", "T"),
                        }} />
                      </details>}
                    </li>
                  ))}
                </ul> : <p className="mt-3 text-sm text-muted-foreground">No classes planned yet.</p>}
              </div>
            </article>
          ))}
        </section>
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="mb-4 text-xl font-semibold">Create a batch</h2>
          <CreateBatchForm id={randomUUID()} />
        </section>
      </div>
    )}
  </section>;
}
