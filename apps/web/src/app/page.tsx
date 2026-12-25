import { redirect } from "next/navigation";
import { getWebActor } from "@/lib/auth/web-session";

export default async function Home() {
  const actor = await getWebActor().catch(() => null);
  redirect(actor ? `/dashboard/${actor.role}` : "/login");
}
