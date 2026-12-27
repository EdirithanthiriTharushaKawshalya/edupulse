import { redirect } from "next/navigation";
import { z } from "zod";

export default async function ResultsReleaseQueue({ searchParams }: { searchParams: Promise<{ lesson?: string }> }) {
  const lesson = z.uuid().safeParse((await searchParams).lesson).data;
  redirect(lesson ? `/papers?lesson=${lesson}&view=marked` : "/papers");
}
