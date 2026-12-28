import "server-only";
import { submissionIntentSchema } from "@edupulse/validation";
import { createAdminSupabase } from "@/lib/supabase/server";

export async function issueQuarantineIntent(actor: { id: string; sessionId: string }, assignmentId: string) {
  const client = createAdminSupabase();
  const { data, error } = await client.rpc("prepare_submission_upload", {
    p_student_id: actor.id, p_session_id: actor.sessionId, p_assignment_id: assignmentId,
  });
  if (error?.code === "55000") return { state: "FINALIZED" as const };
  if (error || data.length !== 1) return null;
  const asset = data[0];
  const signed = await client.storage.from("edu-quarantine").createSignedUploadUrl(asset.object_path, { upsert: false });
  if (signed.error) throw new Error("Unable to sign the quarantine upload.");
  return submissionIntentSchema.parse({ assetId: asset.asset_id, uploadUrl: signed.data.signedUrl, state: "QUARANTINE" });
}
