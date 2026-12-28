import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function DemoPage({ searchParams }: {
  searchParams: Promise<{ role?: string }>;
}) {
  if (process.env.NODE_ENV === "development" && process.env.EDUPULSE_DEMO_MODE === "true") {
    const [{ role }, { DemoWorkspace }] = await Promise.all([searchParams, import("@edupulse/ui/demo")]);
    return <div className="web-demo px-3 py-5 sm:px-6 sm:py-8"><DemoWorkspace initialRole={role} /></div>;
  }

  notFound();
}
