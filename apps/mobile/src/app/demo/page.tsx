import { notFound } from "next/navigation";

export default async function DemoPage() {
  if (process.env.NODE_ENV === "development" && process.env.EDUPULSE_DEMO_MODE === "true") {
    const { DemoWorkspace } = await import("@edupulse/ui/demo");
    return <DemoWorkspace />;
  }

  notFound();
}
