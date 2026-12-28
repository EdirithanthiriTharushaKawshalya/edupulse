import Link from "next/link";
import Image from "next/image";
import { GraduationCap, LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { logoutAction } from "@/lib/auth/actions";
import { WorkspaceMobileMenu, WorkspaceNav } from "./workspace-nav";

const roleLabels = {
  student: "Student",
  teacher: "Teacher",
  marker: "Marker",
  technical_admin: "Technical administrator",
} as const;

function WorkspaceBrand() {
  return <Link href="/" className="flex min-h-11 min-w-0 items-center gap-2.5 text-lg font-semibold tracking-tight lg:text-xl">
    <Image src="/edupulse-mark.png" width={36} height={36} alt="" unoptimized className="shrink-0 rounded-full grayscale" />
    EduPulse
  </Link>;
}

function WorkspaceSignOut() {
  return <form action={logoutAction} className="mt-auto shrink-0 border-t border-border pt-2">
    <button className="inline-flex min-h-11 w-full items-center gap-3 rounded-full px-3 text-sm font-medium hover:bg-muted">
      <LogOut size={17} aria-hidden />Sign out
    </button>
  </form>;
}

export function Workspace({ role, children }: {
  role: keyof typeof roleLabels;
  children: ReactNode;
}) {
  return (
    <div className="web-workspace mx-auto grid min-h-dvh max-w-[112rem] grid-cols-[minmax(0,1fr)] content-start gap-3 px-3 pb-3 sm:px-5 sm:pb-5 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-6 lg:p-6">
      <header className="web-glass sticky top-0 z-20 flex min-h-16 items-center justify-between gap-2 rounded-b-2xl px-3 py-2 lg:hidden">
        <WorkspaceBrand />
        <WorkspaceMobileMenu role={role} roleLabel={roleLabels[role]}>
          <WorkspaceSignOut />
        </WorkspaceMobileMenu>
      </header>
      <aside className="web-glass hidden min-w-0 rounded-[1.75rem] p-2.5 lg:sticky lg:top-6 lg:flex lg:h-[calc(100dvh-3rem)] lg:flex-col lg:self-start">
        <div className="shrink-0 px-3 pb-6 pt-3"><WorkspaceBrand /></div>
        <WorkspaceNav role={role} />
        <WorkspaceSignOut />
      </aside>
      <main className="min-w-0">
        <div className="web-glass hidden min-h-14 items-center justify-between gap-2 rounded-[1.5rem] px-5 py-2 lg:flex">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <GraduationCap size={18} aria-hidden /> O/L Mathematics
          </span>
          <span className="rounded-full bg-white px-3 py-1.5 text-xs font-medium">{roleLabels[role]}</span>
        </div>
        <div className="min-w-0 px-1 pb-10 pt-2 sm:px-3 sm:pt-4 lg:px-5 lg:pt-6">
          {children}
        </div>
      </main>
    </div>
  );
}

export function WorkspaceHeading({ children, banner, action }: {
  children: ReactNode;
  banner?: keyof typeof roleLabels;
  action?: ReactNode;
}) {
  return (
    <header data-banner={banner} className={banner
      ? "workspace-banner mb-6 flex min-h-48 flex-col items-start justify-end gap-4 rounded-[1.75rem] p-5 text-white sm:mb-8 sm:min-h-64 sm:p-8"
      : "mb-5 sm:mb-6"}>
      <h1 className="max-w-full wrap-anywhere sm:max-w-3xl text-[clamp(2rem,4vw,3.75rem)] leading-[1.04] font-semibold tracking-[-0.05em]">{children}</h1>
      {action}
    </header>
  );
}
