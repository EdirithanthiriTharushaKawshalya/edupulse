import { FilterBar, FilterSelect } from "@edupulse/ui";
import Link from "next/link";
import { z } from "zod";

export const lessonFilters = z.array(z.object({ id: z.uuid(), title: z.string(), batch: z.string() }));

export function LessonFilter({ lessons, current, action, view, views }: {
  lessons: z.infer<typeof lessonFilters>; current: string | null; action: string; view?: string; views?: Record<string, string>;
}) {
  if (!views && !lessons.length && !current) return null;
  return <FilterBar action={action} aria-label="Filter lesson papers" className="mb-5"
    reset={current && <Link href={view && view !== "all" ? `${action}?view=${view}` : action} className="filter-bar-clear">Clear</Link>}>
    {!views && view && view !== "all" && <input name="view" type="hidden" value={view} />}
    {views && <FilterSelect label="Status" name="view" defaultValue={view}>
      {Object.entries(views).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </FilterSelect>}
    {(lessons.length > 0 || current) && <FilterSelect label="Lesson group" name="lesson" defaultValue={current ?? ""}>
      <option value="">All lesson groups</option>
      {lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.batch} · {lesson.title}</option>)}
    </FilterSelect>}
  </FilterBar>;
}
