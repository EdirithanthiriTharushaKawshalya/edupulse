import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function DemoPage({ searchParams }: {
  searchParams: Promise<{ role?: string }>;
}) {
  if (process.env.NODE_ENV === "development" && process.env.EDUPULSE_DEMO_MODE === "true") {
    const [{ role }, { DemoWorkspace }] = await Promise.all([searchParams, import("@edupulse/ui/demo")]);
    return <DemoWorkspace initialRole={role} />;
  }

  notFound();
}
