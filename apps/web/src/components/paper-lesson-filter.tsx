import Link from "next/link";
import { z } from "zod";

export const lessonFilters = z.array(z.object({ id: z.uuid(), title: z.string(), batch: z.string() }));

export function LessonFilter({ lessons, current, action, view, views }: {
  lessons: z.infer<typeof lessonFilters>; current: string | null; action: string; view?: string; views?: Record<string, string>;
}) {
  if (!views && !lessons.length && !current) return null;
  return <form action={action} className="mb-5 flex flex-wrap items-end gap-2">
    {!views && view && view !== "all" && <input name="view" type="hidden" value={view} />}
    {views && <label className="grid gap-1 text-sm font-semibold">Status
      <select name="view" defaultValue={view} className="min-h-11 rounded-lg border border-border bg-card px-3">
        {Object.entries(views).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>}
    {(lessons.length > 0 || current) && <label className="grid max-w-full gap-1 text-sm font-semibold">Lesson group
      <select name="lesson" defaultValue={current ?? ""} className="min-h-11 max-w-full rounded-lg border border-border bg-card px-3">
        <option value="">All lesson groups</option>
        {lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.batch} · {lesson.title}</option>)}
      </select>
    </label>}
    <button className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Filter</button>
    {current && <Link href={view && view !== "all" ? `${action}?view=${view}` : action}
      className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-primary underline">Clear</Link>}
  </form>;
}
