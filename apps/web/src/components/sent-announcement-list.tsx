import { EmptyState } from "@edupulse/ui";
import type { SentAnnouncements } from "@/features/communications/schemas";

const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });

export function SentAnnouncementList({ items }: { items: SentAnnouncements }) {
  if (!items.length) return <EmptyState className="mt-2">No announcements sent yet.</EmptyState>;
  return <ul aria-label="Sent announcements" className="mt-2 max-h-96 divide-y divide-border overflow-auto">
    {items.map((item) => <li key={item.id} className="py-3">
      <p className="break-words font-semibold">{item.title}</p>
      <p className="break-words text-sm text-muted-foreground">
        {item.batch} / {item.student ?? `${item.recipients} ${item.recipients === 1 ? "student" : "students"}`} /{" "}
        <time dateTime={item.createdAt}>{date.format(new Date(item.createdAt))}</time>
      </p>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm">{item.body}</p>
    </li>)}
  </ul>;
}
