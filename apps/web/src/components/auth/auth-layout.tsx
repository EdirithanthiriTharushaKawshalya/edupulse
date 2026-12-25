import Image from "next/image";
import type { ReactNode } from "react";

export function AuthLayout({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-white lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)]">
      <aside className="auth-study-panel hidden min-h-dvh flex-col justify-between bg-[#102039] bg-cover bg-center p-10 text-white lg:flex xl:p-14">
        <div className="grid h-[154px] w-[216px] place-items-center rounded-2xl bg-[#021931] ring-1 ring-white/10">
          <Image src="/edupulse-logo.webp" width={144} height={101} alt="EduPulse. Measure. Improve. Achieve." unoptimized />
        </div>
        <div className="max-w-lg pb-4">
          <p className="text-5xl font-bold leading-tight tracking-tight xl:text-6xl">O/L Mathematics</p>
          <p className="mt-5 max-w-sm text-lg leading-relaxed text-slate-200">Weekly papers, structured marking and guided practice.</p>
        </div>
      </aside>
      <section className="mx-auto flex w-full max-w-lg flex-col justify-center px-6 py-12 sm:px-12 lg:py-20">
        <div className="mb-8 flex items-center gap-3 text-lg font-bold tracking-tight text-[#102039] lg:hidden">
          <Image src="/edupulse-mark.png" width={36} height={36} alt="" unoptimized className="rounded-lg" />
          EduPulse
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-[#102039] sm:text-4xl">{title}</h1>
        <p className="mb-8 mt-3 text-sm leading-relaxed text-slate-600">{description}</p>
        {children}
      </section>
    </main>
  );
}
