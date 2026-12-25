type Lesson = { id: string; title: string; video_id: string };
type Recording = { id: string; title: string; description: string | null; url: string };
type ClassHistoryItem = { id: string; title: string; starts_at: string; status: "CANCELLED" | "FINISHED" };
const classDate = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

export function LearningMaterials({ lessons, recordings, classHistory = [] }: {
  lessons: Lesson[]; recordings: Recording[]; classHistory?: ClassHistoryItem[];
}) {
  const availableRecordings = recordings.filter(({ url }) => url);
  const recordingsByClass = new Map(availableRecordings.map((recording) => [recording.id, recording]));
  const historyIds = new Set(classHistory.map(({ id }) => id));
  const olderRecordings = availableRecordings.filter(({ id }) => !historyIds.has(id));
  if (!lessons.length && !availableRecordings.length && !classHistory.length) return null;
  return (
    <section className="mt-5 grid gap-4" aria-label="Learning materials">
      {lessons.length > 0 && <div>
        <h3 className="font-semibold">Video lessons</h3>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">{lessons.map((lesson) => (
          <article key={lesson.id} className="min-w-0 rounded-xl border border-border p-3">
            <h4 className="mb-2 text-sm font-medium">{lesson.title}</h4>
            <iframe className="aspect-video w-full rounded-lg bg-muted"
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(lesson.video_id)}`} title={lesson.title}
              loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture" allowFullScreen />
            <a className="mt-2 inline-flex min-h-11 items-center text-sm text-primary underline"
              href={`https://www.youtube.com/watch?v=${encodeURIComponent(lesson.video_id)}`} target="_blank" rel="noreferrer">Open on YouTube</a>
          </article>
        ))}</div>
      </div>}
      {classHistory.length > 0 && <details className="rounded-xl border border-border px-4 py-2">
        <summary className="min-h-9 cursor-pointer py-2 text-sm font-semibold text-primary">Class history</summary>
        <ul className="divide-y divide-border text-sm">{classHistory.map((item) => {
          const recording = recordingsByClass.get(item.id);
          return <li key={item.id} className="py-3">
            <p className="font-medium">{item.title}</p>
            <p className="text-muted-foreground">{classDate.format(new Date(item.starts_at))} · {item.status === "CANCELLED" ? "Cancelled" : "Finished"}</p>
            {recording && <>
              <a href={recording.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-medium text-primary underline">Watch {recording.title}</a>
              {recording.description && <p className="text-muted-foreground">{recording.description}</p>}
            </>}
          </li>;
        })}</ul>
      </details>}
      {olderRecordings.length > 0 && <div>
        <h3 className="font-semibold">Class recordings</h3>
        <ul className="mt-2 grid gap-2">{olderRecordings.map((recording) => <li key={recording.id} className="rounded-xl border border-border p-3">
          <a href={recording.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">{recording.title}</a>
          {recording.description && <p className="text-sm text-muted-foreground">{recording.description}</p>}
        </li>)}</ul>
      </div>}
    </section>
  );
}
