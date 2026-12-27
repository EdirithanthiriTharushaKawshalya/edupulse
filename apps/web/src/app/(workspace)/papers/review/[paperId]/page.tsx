import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { MarkedPaperReview } from "@/components/marked-paper-review";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";

export default async function ReviewPaper({ params, searchParams }: {
  params: Promise<{ paperId: string }>; searchParams: Promise<{ lesson?: string }>;
}) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect("/papers");
  const paper = z.uuid().safeParse((await params).paperId);
  if (!paper.success) notFound();
  const lesson = z.uuid().safeParse((await searchParams).lesson).data;
  return <MarkedPaperReview actor={actor} paperId={paper.data} lesson={lesson} />;
}
