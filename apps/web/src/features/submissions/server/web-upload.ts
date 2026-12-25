"use server";

import { z } from "zod";
import { getWebActor } from "@/lib/auth/web-session";
import { issueQuarantineIntent } from "./intent";

export async function createWebSubmissionIntent(assignmentId: string) {
  const id = z.uuid().safeParse(assignmentId);
  if (!id.success) return null;
  try {
    const actor = await getWebActor();
    if (!actor || actor.role !== "student") return null;
    return await issueQuarantineIntent(actor, id.data);
  } catch {
    return null;
  }
}
