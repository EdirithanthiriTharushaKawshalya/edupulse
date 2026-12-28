import Link from "next/link";
import Image from "next/image";
import { GraduationCap, LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { logoutAction } from "@/lib/auth/actions";
import { WorkspaceNav } from "./workspace-nav";

const roleLabels = {
  student: "Student",
  teacher: "Teacher",
  marker: "Marker",
  technical_admin: "Technical administrator",
} as const;

export function Workspace({ role, children }: {
  role: keyof typeof roleLabels;
  children: ReactNode;
}) {
  return (
    <div className="web-workspace mx-auto grid min-h-dvh max-w-[112rem] content-start gap-4 p-3 sm:p-5 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-6 lg:p-6">
      <aside className="web-glass rounded-[1.75rem] p-2.5 lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100dvh-3rem)] lg:min-h-[min(44rem,calc(100dvh-3rem))] lg:flex-col lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2 px-2 pb-3 pt-1 lg:px-3 lg:pb-6 lg:pt-3">
          <Link href="/" className="flex min-h-11 items-center gap-2.5 text-xl font-semibold tracking-tight">
            <Image src="/edupulse-mark.png" width={36} height={36} alt="" unoptimized className="rounded-full grayscale" />
            EduPulse
          </Link>
          <span className="text-right text-xs text-muted-foreground lg:hidden">{roleLabels[role]}</span>
        </div>
        <WorkspaceNav role={role} />
        <form action={logoutAction} className="mt-2 border-t border-border pt-2 lg:mt-auto">
          <button className="inline-flex min-h-11 w-full items-center gap-3 rounded-full px-3 text-sm font-medium hover:bg-muted">
            <LogOut size={17} aria-hidden />Sign out
          </button>
        </form>
      </aside>
      <main className="min-w-0">
        <div className="web-glass flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-[1.5rem] px-4 py-2 sm:px-5">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <GraduationCap size={18} aria-hidden /> O/L Mathematics
          </span>
          <span className="hidden rounded-full bg-white px-3 py-1.5 text-xs font-medium lg:inline">{roleLabels[role]}</span>
        </div>
        <div className="mx-auto max-w-[88rem] px-1 pb-10 pt-5 sm:px-2 sm:pt-8">
          {children}
        </div>
      </main>
    </div>
  );
}

export function WorkspaceHeading({ children, featured = false, action }: {
  children: ReactNode;
  featured?: boolean;
  action?: ReactNode;
}) {
  return (
    <header className={featured
      ? "web-study-art student-study-banner mb-6 flex min-h-48 flex-col items-start justify-end gap-5 rounded-[1.75rem] p-6 text-white sm:mb-8 sm:min-h-64 sm:p-8"
      : "mb-6 px-1 py-2 sm:mb-8"}>
      <h1 className="max-w-3xl break-words text-[clamp(2rem,4vw,3.75rem)] leading-[1.04] font-semibold tracking-[-0.05em]">{children}</h1>
      {action}
    </header>
  );
}
