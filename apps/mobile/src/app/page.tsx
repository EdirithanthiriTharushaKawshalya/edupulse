import Link from "next/link";
import Image from "next/image";
import { ConnectionCheck } from "@/components/connection-check";

export default function Home() {
  return (
    <main className="mobile-auth grid min-h-dvh place-items-center p-4">
      <section className="mobile-glass w-full max-w-md rounded-[2rem] p-6">
        <Image src="/edupulse-mark.png" width={48} height={48} alt="EduPulse" unoptimized className="rounded-full grayscale" />
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">EduPulse student app</h1>
        <p className="mt-3 text-muted-foreground">
          Open your classes, papers, results, and learning materials.
        </p>
        <Link href="/dashboard/" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
          Student sign-in
        </Link>
        <ConnectionCheck />
        {process.env.NODE_ENV === "development" && process.env.EDUPULSE_DEMO_MODE === "true" && (
          <Link href="/demo" className="mt-4 inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 text-sm font-semibold text-primary">
            Open demo workspace
          </Link>
        )}
      </section>
    </main>
  );
}
