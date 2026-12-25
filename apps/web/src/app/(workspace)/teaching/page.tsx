import { randomUUID } from "node:crypto";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminSupabase } from "@/lib/supabase/server";
import { CreateBatchForm, ScheduleClassForm } from "@/components/auth/teaching-forms";

const batchList = z.array(z.object({
  id: z.uuid(), name: z.string(), startsOn: z.iso.date(), endsOn: z.iso.date(), medium: z.enum(["en", "si"]),
  students: z.number().int(), classes: z.array(z.object({ id: z.uuid(), title: z.string(), starts_at: z.iso.datetime({ offset: true }) })),
}));
const dateTime = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

export default async function Teaching() {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const result = await createAdminSupabase().rpc("list_teacher_batches", { p_user_id: actor.id, p_session_id: actor.sessionId });
  const batches = batchList.safeParse(result.data);
  return <section>
      <WorkspaceHeading>Batches and classes</WorkspaceHeading>
    {result.error || !batches.success ? <p role="alert">The batch list is unavailable.</p> : (
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="grid gap-4" aria-label="Assigned batches">
          {!batches.data.length && <p>You have no assigned batches yet.</p>}
          {batches.data.map((batch) => <section key={batch.id} className="rounded-lg border border-border bg-card p-5">
            <h2 className="text-xl font-semibold">{batch.name}</h2>
            <p className="text-sm text-muted-foreground">{batch.students} active students · {batch.medium === "si" ? "Sinhala" : "English"}</p>
            <p className="mt-1 text-sm">{batch.startsOn} to {batch.endsOn}</p>
            <h3 className="mt-4 font-medium">Upcoming Zoom classes</h3>
            {batch.classes.length ? <ul className="my-2 grid gap-2 text-sm">{batch.classes.map((item) => <li key={item.id}>{item.title} · {dateTime.format(new Date(item.starts_at))}</li>)}</ul>
              : <p className="mt-1 text-sm text-muted-foreground">No upcoming classes.</p>}
            <details className="mt-4"><summary className="cursor-pointer font-medium text-primary">Schedule a Zoom class</summary>
              <ScheduleClassForm key={randomUUID()} id={randomUUID()} batchId={batch.id} /></details>
          </section>)}
        </section>
        <section className="rounded-lg border border-border bg-card p-5">
          <h2 className="mb-4 text-xl font-semibold">Create a batch</h2>
          <CreateBatchForm key={randomUUID()} id={randomUUID()} />
        </section>
      </div>
    )}
  </section>;
}
