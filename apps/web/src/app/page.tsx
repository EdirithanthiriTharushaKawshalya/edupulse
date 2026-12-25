import Link from "next/link";
export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl items-center p-5 sm:p-12">
      <section className="w-full rounded-lg border border-border bg-card p-6 sm:p-10">
        <p className="text-sm font-bold text-primary">EduPulse</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">O/L Mathematics</h1>
        <p className="mt-3 max-w-xl text-muted-foreground">
          The EduPulse workspace is being prepared for weekly papers, marking and progress reports.
        </p>
        {process.env.NODE_ENV === "development" && process.env.EDUPULSE_DEMO_MODE === "true" && (
          <Link href="/demo" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
            Open demo workspace
          </Link>
        )}
      </section>
    </main>
  );
}
