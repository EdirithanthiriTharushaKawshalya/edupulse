import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { WorkspaceHeading } from "@/components/workspace";
import { MarkedPdfUpload, MarkerTotalForm } from "@/components/paper-work-forms";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const marking = z.object({
  title: z.string(), code: z.string(), state: z.string(), scan: z.string().nullable(),
  maximum: z.number().int().positive().nullable(), earned: z.number().int().nonnegative().nullable(),
  available: z.number().int().positive().nullish(),
});

export default async function MarkPaper({ params, searchParams }: { params: Promise<{ scriptId: string }>; searchParams: Promise<{ lesson?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "marker") redirect("/papers");
  const id = z.uuid().safeParse((await params).scriptId);
  if (!id.success) notFound();
  const result = await createAdminSupabase().rpc("marker_total_work", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_script_id: id.data,
  });
  if (!result.error && !result.data) notFound();
  const parsed = marking.safeParse(result.data);
  const lesson = z.uuid().safeParse((await searchParams).lesson).data;
  return <section className="max-w-3xl">
    <Link href={lesson ? `/papers?lesson=${lesson}` : "/papers"} className="mb-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Back to paper group</Link>
    <WorkspaceHeading>{parsed.success ? parsed.data.title : "Marking form"}</WorkspaceHeading>
    {result.error || !parsed.success ? <p role="alert">The marking form is unavailable.</p> : <>
      <p className="break-words text-sm text-muted-foreground">{parsed.data.code}</p>
      <a className="mb-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline" href={`/papers/pdf/${id.data}`}>Download anonymous answer PDF</a>
      {parsed.data.state === "SUBMITTED" ? <section className="rounded-xl border border-border bg-card p-4">
        <p className="font-semibold">Submitted for teacher review</p>
        {parsed.data.earned !== null && parsed.data.available != null &&
          <p className="mt-1 text-sm">Total marks: {parsed.data.earned / 100} / {parsed.data.available / 100}</p>}
        {parsed.data.scan === "PENDING" && <p className="mt-1 text-sm text-muted-foreground">The marked PDF is awaiting verification.</p>}
      </section> : <>
        <MarkedPdfUpload script={id.data} scan={parsed.data.scan} />
        <MarkerTotalForm script={id.data} maximum={parsed.data.available ?? parsed.data.maximum} earned={parsed.data.earned} scan={parsed.data.scan} />
      </>}
    </>}
  </section>;
}
