import { FilterTabs } from "@edupulse/ui";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Download } from "lucide-react";
import type { ReactNode } from "react";

export function PaperGroupHeader({ title, batch, group, view }: {
  title: string;
  batch?: string;
  group?: string;
  view?: "submissions" | "marked" | "settings";
}) {
  const groupQuery = group ? encodeURIComponent(group) : undefined;
  return <header className="mb-5 grid justify-items-start gap-3 sm:mb-6">
    <Link href="/papers" className="web-action"><ArrowLeft size={16} aria-hidden />All paper groups</Link>
    <div className="min-w-0">
      <h1 className="break-words text-[clamp(2rem,3.25vw,3.25rem)] font-semibold leading-tight tracking-[-0.045em]">{title}</h1>
      {batch && <p className="mt-1 break-words text-sm text-muted-foreground">{batch}</p>}
    </div>
    {groupQuery && <FilterTabs aria-label="Paper group">
      <Link href={`/papers?lesson=${groupQuery}`} aria-current={view === "submissions" ? "page" : undefined}>Submissions</Link>
      <Link href={`/papers?lesson=${groupQuery}&view=marked`} aria-current={view === "marked" ? "page" : undefined}>Marked papers</Link>
      <Link href={`/papers/setup?lesson=${groupQuery}`} aria-current={view === "settings" ? "page" : undefined}>Group settings</Link>
    </FilterTabs>}
  </header>;
}

export function PaperSubmissionActions({ submission, reviewPaper, children }: {
  submission: string;
  reviewPaper?: string;
  children?: ReactNode;
}) {
  return <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
    <a href={`/papers/pdf/${submission}`} className="web-action"><Download size={16} aria-hidden />Download original PDF</a>
    {reviewPaper && <Link href={`/papers/review/${reviewPaper}`} className="web-action">Review marks <ArrowUpRight size={16} aria-hidden /></Link>}
    {children}
  </div>;
}
