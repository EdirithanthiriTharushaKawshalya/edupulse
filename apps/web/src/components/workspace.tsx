import Link from "next/link";
import Image from "next/image";
import { LogOut } from "lucide-react";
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
    <div className="min-h-dvh bg-[#f4f6fa] lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="bg-[#102039] text-slate-200 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex items-center justify-between px-4 py-4 lg:px-6 lg:py-7">
          <Link href="/" className="flex items-center gap-3 text-lg font-bold tracking-tight text-white">
            <Image src="/edupulse-mark.png" width={36} height={36} alt="" unoptimized className="rounded-lg" />
            EduPulse
          </Link>
          <span className="text-xs text-slate-300 lg:hidden">{roleLabels[role]}</span>
        </div>
        <WorkspaceNav role={role} />
        <form action={logoutAction} className="border-t border-white/10 px-3 py-1 lg:mt-auto lg:px-4 lg:py-4">
          <button className="inline-flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-white/8 hover:text-white focus-visible:outline-2 focus-visible:outline-teal-200">
            <LogOut size={17} aria-hidden />Sign out
          </button>
        </form>
      </aside>
      <main className="min-w-0">
        <div className="border-b border-slate-200 bg-white px-5 py-4 sm:px-8">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-slate-800">O/L Mathematics</span>
            <span className="hidden text-slate-600 lg:inline">{roleLabels[role]}</span>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-5 pb-10 pt-7 sm:px-8 sm:pt-10">
          {children}
        </div>
      </main>
    </div>
  );
}

export function WorkspaceHeading({ children, featured = false }: { children: ReactNode; featured?: boolean }) {
  if (featured) {
    return (
      <header className="student-study-banner mb-6 flex min-h-32 items-end overflow-hidden rounded-2xl bg-[#102039] p-5 text-white sm:mb-8 sm:min-h-44 sm:p-7">
        <h1 className="max-w-md text-3xl font-bold tracking-tight sm:text-4xl">{children}</h1>
      </header>
    );
  }
  return <h1 className="mb-6 text-3xl font-bold tracking-tight text-[#102039] sm:mb-8 sm:text-4xl">{children}</h1>;
}
