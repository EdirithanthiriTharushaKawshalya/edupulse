import Link from "next/link";
import Image from "next/image";
import { ConnectionCheck } from "@/components/connection-check";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg items-center p-5">
      <section className="w-full rounded-lg border border-border bg-card p-6">
        <Image src="/edupulse-logo.webp" width={144} height={101} alt="EduPulse. Measure. Improve. Achieve." unoptimized className="rounded-2xl" />
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Student app preview</h1>
        <p className="mt-3 text-muted-foreground">
          Check that this app can reach the EduPulse server.
        </p>
        <Link href="/dashboard/" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
          Student sign-in
        </Link>
        <ConnectionCheck />
        {process.env.NODE_ENV === "development" && process.env.EDUPULSE_DEMO_MODE === "true" && (
          <Link href="/demo" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
            Open demo workspace
          </Link>
        )}
      </section>
    </main>
  );
}
