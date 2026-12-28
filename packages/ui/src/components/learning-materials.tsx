import { ClassStatus } from "./status";
import { DriveRecordingPlayer } from "./drive-recording-player";
import { VideoLessonCard } from "./video-lesson-card";

type Lesson = { id: string; title: string; video_id: string };
type DriveLesson = { id: string; title: string; billing_month: string; url: string };
type Recording = { id: string; title: string; description: string | null; url: string };
type ClassHistoryItem = { id: string; title: string; starts_at: string; status: "CANCELLED" | "FINISHED" };
const classDate = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

export function LearningMaterials({ lessons, recordings, classHistory = [], driveLessons = [], inlineDrive = false, className = "mt-5" }: {
  lessons: Lesson[]; recordings: Recording[]; classHistory?: ClassHistoryItem[]; driveLessons?: DriveLesson[]; inlineDrive?: boolean; className?: string;
}) {
  const availableRecordings = recordings.filter(({ url }) => url);
  const recordingsByClass = new Map(availableRecordings.map((recording) => [recording.id, recording]));
  const historyIds = new Set(classHistory.map(({ id }) => id));
  const olderRecordings = availableRecordings.filter(({ id }) => !historyIds.has(id));
  if (!lessons.length && !driveLessons.length && !availableRecordings.length && !classHistory.length) return null;
  return (
    <section className={`grid gap-4 ${className}`} aria-label="Learning materials">
      {driveLessons.length > 0 && <div>
        <h3 className="font-semibold">Monthly video lessons</h3>
        <ul className="mt-2 grid gap-3 sm:grid-cols-2">{driveLessons.map((lesson) =>
          <li key={lesson.id} className="rounded-xl border border-border p-3">
            <p className="font-medium">{lesson.title}</p>
            <p className="text-sm text-muted-foreground">{new Intl.DateTimeFormat("en-LK", {
              month: "long", year: "numeric", timeZone: "UTC",
            }).format(new Date(lesson.billing_month))}</p>
            {inlineDrive ? <DriveRecordingPlayer url={lesson.url} title={lesson.title} /> :
              <a href={lesson.url} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary underline">Watch lesson</a>}
          </li>)}</ul>
      </div>}
      {lessons.length > 0 && <div>
        <h3 className="font-semibold">Video lessons</h3>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">{lessons.map((lesson) => (
          <VideoLessonCard key={`${lesson.id}:${lesson.video_id}`} title={lesson.title} videoId={lesson.video_id} />
        ))}</div>
      </div>}
      {classHistory.length > 0 && <details className="rounded-xl border border-border px-4 py-2">
        <summary className="min-h-9 cursor-pointer py-2 text-sm font-semibold text-primary">Class history</summary>
        <ul className="divide-y divide-border text-sm">{classHistory.map((item) => {
          const recording = recordingsByClass.get(item.id);
          return <li key={item.id} className="py-3">
            <p className="font-medium">{item.title}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-muted-foreground"><time dateTime={item.starts_at}>{classDate.format(new Date(item.starts_at))}</time><ClassStatus state={item.status} /></div>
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
