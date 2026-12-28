import Image from "next/image";
import type { ReactNode } from "react";

export function AuthLayout({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <main className="auth-canvas grid min-h-dvh place-items-center px-4 py-8 sm:px-8">
      <section className="web-glass min-w-0 w-full max-w-md rounded-[2rem] p-2.5">
        <div className="flex items-center gap-3 px-5 py-4 sm:px-7">
          <Image src="/edupulse-mark.png" width={32} height={32} alt="" unoptimized className="rounded-full grayscale" />
          <span className="text-lg font-semibold tracking-tight">EduPulse</span>
        </div>
        <div className="rounded-[1.5rem] border border-white bg-white/75 px-5 py-7 sm:p-8">
          <h1 className="wrap-anywhere text-3xl leading-tight font-semibold tracking-[-0.045em] sm:text-4xl">{title}</h1>
          <p className="mb-7 mt-3 text-sm leading-relaxed text-muted-foreground">{description}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
