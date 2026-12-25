import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getWebActor } from "./web-session";

export const requireWorkspaceActor = cache(async () => {
  const actor = await getWebActor().catch(() => null);
  if (!actor) redirect("/login");
  return actor;
});
