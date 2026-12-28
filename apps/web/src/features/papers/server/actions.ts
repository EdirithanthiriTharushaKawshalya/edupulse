"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { maxSubmissionBytes, submissionIntentSchema, validatePdfEnvelope } from "@edupulse/validation";
import { verifyPdfBytes } from "@/features/submissions/server/pdf-scanner";
import { getWebActor } from "@/lib/auth/web-session";
import { createAdminSupabase } from "@/lib/supabase/server";

export async function assignPaperAction(_state: { message: string }, form: FormData) {
  const input = z.object({ submission: z.uuid(), marker: z.uuid(), reviewed: z.literal("on") }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Choose a marker and confirm you reviewed the PDF for identifying information." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("assign_reviewed_script", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_submission_id: input.data.submission, p_marker_id: input.data.marker,
    });
    if (result.error) return { message: "Could not assign this submission. Check that it is current, verified, and in the marker’s batch." };
    revalidatePath("/papers");
    revalidatePath("/dashboard/teacher");
  } catch {
    return { message: "The marker assignment could not be completed." };
  }
  const lesson = z.uuid().safeParse(form.get("lesson"));
  redirect(lesson.success ? `/papers?lesson=${lesson.data}&updated=assigned` : "/papers?view=older&updated=assigned");
}

export async function prepareMarkedPdf(scriptId: string) {
  const id = z.uuid().safeParse(scriptId);
  if (!id.success) return null;
  try {
    const actor = await getWebActor();
    if (actor?.role !== "marker") return null;
    const client = createAdminSupabase();
    const result = await client.rpc("prepare_marked_script_upload", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_script_id: id.data,
    });
    const asset = result.error ? null : result.data[0];
    if (!asset) return null;
    const signed = await client.storage.from("edu-quarantine").createSignedUploadUrl(asset.object_path, { upsert: false });
    if (signed.error) return null;
    return submissionIntentSchema.parse({ assetId: asset.asset_id, uploadUrl: signed.data.signedUrl, state: "QUARANTINE" });
  } catch {
    return null;
  }
}

const markAmount = z.string().regex(/^\d{1,7}(?:\.\d{1,2})?$/).transform((value) => Math.round(Number(value) * 100));
const totalInput = z.object({
  script: z.uuid(),
  earned: markAmount,
  available: markAmount,
}).refine(({ earned, available }) => available > 0 && earned <= available);

export async function submitMarkerTotalAction(_state: { message: string }, form: FormData) {
  const input = totalInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Enter marks earned and a positive maximum. Marks earned must not exceed the maximum." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "marker") return { message: "Marker access is required." };
    const result = await createAdminSupabase().rpc("submit_marker_total", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_script_id: input.data.script, p_earned: input.data.earned,
      p_available: input.data.available,
    });
    if (!result.error) {
      if (result.data === "PDF_REQUIRED") return { message: "Upload the marked PDF before submitting the score." };
      if (result.data === "INVALID_TOTAL") return { message: "The score must be between zero and the paper’s maximum." };
      if (result.data === "SUBMITTED") {
        revalidatePath("/papers");
        revalidatePath(`/papers/mark/${input.data.script}`);
        revalidatePath("/dashboard/teacher");
        return { message: "Marked PDF and total submitted for teacher review." };
      }
    }
  } catch {}
  return { message: "The score could not be submitted." };
}
export async function releasePaperAction(_state: { message: string }, form: FormData) {
  const input = z.object({ paper: z.uuid(), mode: z.enum(["ready", "complete"]), approve: z.literal("on") })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Confirm approval before releasing marks." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("release_teacher_results", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_paper_id: input.data.paper, p_mode: input.data.mode,
    });
    const parsed = z.object({ status: z.enum(["RELEASED", "WINDOW_OPEN", "BLOCKED", "NOTHING_READY"]), count: z.number().int() }).safeParse(result.data);
    if (!result.error && parsed.success) {
      if (parsed.data.status === "WINDOW_OPEN") return { message: "Wait until the submission window closes." };
      if (parsed.data.status === "BLOCKED") return { message: "Some submissions still need marking or PDF verification." };
      if (parsed.data.status === "NOTHING_READY") return { message: "No new results are ready to release." };
      revalidatePath("/papers");
      revalidatePath("/papers/results");
      revalidatePath(`/papers/review/${input.data.paper}`);
      revalidatePath("/dashboard/teacher");
      revalidatePath("/dashboard/student");
      return { message: `Released ${parsed.data.count} results for this paper.` };
    }
  } catch {}
  return { message: "Results could not be released. The submission window must be closed and every accepted script marked." };
}


export async function verifyStudentPdfAction(_state: { message: string }, form: FormData) {
  const asset = z.uuid().safeParse(form.get("asset"));
  const marked = form.get("kind") === "marked";
  const paper = z.uuid().safeParse(form.get("paper"));
  if (!asset.success) return { message: "This upload could not be identified." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const admin = createAdminSupabase();
    const scope = { p_user_id: actor.id, p_session_id: actor.sessionId, p_asset_id: asset.data };
    const target = await admin.rpc(marked ? "teacher_marked_scan_target" : "teacher_pdf_scan_target", scope);
    if (target.error?.code === "PGRST202") return { message: "Apply the PDF verification database update before scanning." };
    if (target.error || !target.data) return { message: "This upload is no longer awaiting verification." };

    const ref = process.env.EDUPULSE_DEV_AUTH_PROJECT_REF;
    const localAllowed = process.env.NODE_ENV === "development" && !!ref
      && process.env.NEXT_PUBLIC_SUPABASE_URL === `https://${ref}.supabase.co`
      && (await admin.rpc("is_development_seed_target", { p_project_ref: ref })).data === true;
    const filename = `${asset.data}.pdf`;
    const validPath = target.data === filename || (localAllowed &&
      ["edupulse-sql-editor-v1", `edupulse-dev-v1/${ref}`].some((folder) => target.data === `${folder}/${filename}`));
    if (!validPath) return { message: "This upload could not be verified from its stored location." };
    const source = await admin.storage.from("edu-quarantine").download(target.data);
    if (source.error || source.data.size > maxSubmissionBytes) return { message: "The quarantined PDF could not be read." };
    const bytes = new Uint8Array(await source.data.arrayBuffer());

    let clean = false;
    let pdf = true;
    try { validatePdfEnvelope(bytes); } catch { pdf = false; }
    if (pdf) {
      const result = await verifyPdfBytes(bytes, localAllowed);
      if (result === "unconfigured") return { message: "No PDF scanner is configured for this environment. The upload stays in quarantine." };
      if (result === "unavailable") return { message: "The scanner did not return a clean verdict. Try again when it is available." };
      clean = result === "clean";
    }
    if (clean) {
      const documents = admin.storage.from("edu-documents");
      const copy = await documents.upload(target.data, bytes, { contentType: "application/pdf", upsert: false });
      if (copy.error) {
        const existing = await documents.download(target.data);
        if (existing.error || existing.data.size !== bytes.length
          || !Buffer.from(await existing.data.arrayBuffer()).equals(Buffer.from(bytes))) {
          return { message: "The verified file could not be moved to private documents. Try again." };
        }
      }
    }
    const result = await admin.rpc(marked ? "finish_teacher_marked_scan" : "finish_teacher_pdf_scan", { ...scope, p_bytes: bytes.length, p_clean: clean });
    revalidatePath("/papers");
    revalidatePath("/dashboard/student");
    if (marked && paper.success) revalidatePath(`/papers/review/${paper.data}`);
    if (!result.error && result.data === "ACCEPTED") return { message: marked
      ? "Marked PDF verified. It is now available for review."
      : "PDF verified. Review the accepted script before assigning a marker." };
    if (!result.error && result.data === "REJECTED") return { message: marked ? "The marked PDF failed verification and was returned to the marker." : "The PDF did not pass verification or was uploaded outside the submission window." };
    if (!result.error && result.data === "DEADLINE_CLOSED") return { message: "This PDF arrived after the group submission deadline and was rejected." };
    if (!result.error && result.data === "GROUP_UPLOAD_FINALIZED") return { message: "This duplicate was rejected. Only the first upload in a paper group can be verified." };
    if (!result.error && result.data === "REPLACEMENT_BLOCKED") return { message: "This replacement was rejected. A newer script was accepted, marking started, or the replacement deadline passed." };
  } catch {}
  return { message: "PDF verification could not complete. The upload remains unavailable to markers." };
}


const title = z.string().trim().min(1).max(120);
const groupInput = z.object({ batch: z.uuid(), id: z.uuid(), title });
const localDeadline = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .transform((value) => `${value}:00+05:30`).pipe(z.iso.datetime({ offset: true }));
const lessonPaper = z.object({
  lesson: z.uuid(), id: z.uuid(), title, instructions: z.string().trim().max(8000),
});

export async function savePaperGroupDeadlineAction(_state: { message: string }, form: FormData) {
  const input = z.object({ group: z.uuid(), deadline: localDeadline }).safeParse(Object.fromEntries(form));
  if (!input.success || Date.parse(input.data.deadline) <= Date.now()) return { message: "Choose a future deadline in Sri Lanka time." };
  const actor = await getWebActor().catch(() => null);
  if (actor?.role !== "teacher") return { message: "Sign in as a teacher to save the group deadline." };

  try {
    const result = await createAdminSupabase().rpc("set_paper_group_deadline", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_group: input.data.group, p_deadline: input.data.deadline,
    });
    if (result.error?.code === "55000") return { message: "This group has an archived paper or a published deadline that has already passed." };
    if (result.error?.code === "42501") return { message: "This group is unavailable to your teacher account." };
    if (result.error?.code === "22023") return { message: "Choose a future deadline in Sri Lanka time." };
    if (result.error?.code === "PGRST202" || result.error?.code === "42883") {
      return { message: "The database update for group deadlines is missing. The deadline was not saved." };
    }
    if (result.error) return { message: "The shared deadline could not be saved. Refresh and try again." };
  } catch {
    return { message: "The shared deadline could not be saved. Refresh and try again." };
  }

  revalidatePath("/papers");
  revalidatePath("/papers/setup");
  revalidatePath("/papers/results");
  revalidatePath("/dashboard/student");
  redirect(`/papers/setup?lesson=${input.data.group}&updated=deadline`);
}

export async function savePaperLessonAction(_state: { message: string }, form: FormData) {
  const input = groupInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Choose a batch and enter a lesson group name." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("save_paper_lesson_group", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_batch_id: input.data.batch,
      p_id: input.data.id, p_title: input.data.title,
    });
    if (result.error?.code === "23505") return { message: "This batch already has a lesson group with that name." };
    if (!result.error) {
      revalidatePath("/papers");
      revalidatePath("/papers/setup");
      return { message: "Lesson group saved." };
    }
  } catch {}
  return { message: "The lesson group could not be saved." };
}

export async function saveLessonPaperAction(_state: { message: string }, form: FormData) {
  const input = lessonPaper.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Enter a paper title." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("save_lesson_paper", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_group: input.data.lesson, p_id: input.data.id,
      p_title: input.data.title, p_deadline: null, p_instructions: input.data.instructions,
    });
    if (result.error?.code === "22023") return { message: "Set a future deadline in Group settings before saving this draft." };
    if (!result.error) {
      revalidatePath("/papers/setup");
      return { message: "Paper draft saved. Publish it when students should see it." };
    }
  } catch {}
  return { message: "The paper could not be saved. Only drafts can be edited here." };
}

export async function publishLessonPaperAction(_state: { message: string }, form: FormData) {
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success || form.get("approve") !== "on") return { message: "Confirm that you want to publish this paper." };
  try {
    const actor = await getWebActor();
    if (actor?.role !== "teacher") return { message: "Teacher access is required." };
    const result = await createAdminSupabase().rpc("publish_lesson_paper", {
      p_user_id: actor.id, p_session_id: actor.sessionId, p_id: id.data,
    });
    if (!result.error) {
      revalidatePath("/papers");
      revalidatePath("/papers/setup");
      revalidatePath("/papers/results");
      revalidatePath("/dashboard/student");
      return { message: `Paper published for ${result.data} eligible students.` };
    }
  } catch {}
  return { message: "The paper could not be published. Check the deadline and batch." };
}


export async function createPaperGroupAction(_state: { message: string }, form: FormData) {
  const input = groupInput.extend({ paper: z.uuid(), deadline: localDeadline, instructions: lessonPaper.shape.instructions })
    .safeParse(Object.fromEntries(form));
  if (!input.success || Date.parse(input.data.deadline) <= Date.now()) return { message: "Enter a group name and a future deadline." };
  const actor = await getWebActor();
  if (actor?.role !== "teacher") return { message: "Teacher access is required." };
  const { batch, id, paper, title, deadline, instructions } = input.data;
  const result = await createAdminSupabase().rpc("create_paper_group_with_submission", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_batch_id: batch, p_group_id: id,
    p_paper_id: paper, p_title: title, p_deadline: deadline, p_instructions: instructions,
  });
  if (result.error?.code === "23505") return { message: "A group with that name already exists in this batch." };
  if (result.error?.code === "PGRST202") return { message: "Creating paper groups requires the latest database update." };
  if (result.error) return { message: "Could not create the group. Check the batch and submission deadline." };
  revalidatePath("/papers");
  revalidatePath("/dashboard/student");
  redirect(`/papers?lesson=${id}&updated=created`);
}

export async function assignPaperGroupAction(_state: { message: string }, form: FormData) {
  const input = z.object({ lesson: z.uuid(), marker: z.uuid(), reviewed: z.literal("on"), submissions: z.array(z.uuid()).min(1).max(250) })
    .safeParse({ ...Object.fromEntries(form), submissions: form.getAll("submission") });
  if (!input.success) return { message: "Choose a marker and confirm the selected PDFs are anonymous." };
  const actor = await getWebActor();
  if (actor?.role !== "teacher") return { message: "Teacher access is required." };
  const { lesson, marker, submissions } = input.data;
  const result = await createAdminSupabase().rpc("assign_paper_group_scripts", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_group_id: lesson, p_marker_id: marker, p_submissions: submissions,
  });
  if (result.error) return { message: "Could not assign the scripts. Refresh and check that each script is verified and available." };
  revalidatePath("/papers");
  revalidatePath("/dashboard/marker");
  return { message: `Assigned ${result.data} scripts.` };
}

export async function releasePaperGroupAction(_state: { message: string }, form: FormData) {
  const input = z.object({ lesson: z.uuid(), approve: z.literal("on"), mode: z.enum(["complete", "ready"]).default("complete") }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Confirm that the group is ready to release." };
  const actor = await getWebActor();
  if (actor?.role !== "teacher") return { message: "Teacher access is required." };
  const result = await createAdminSupabase().rpc("release_paper_group", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_group_id: input.data.lesson,
    ...(input.data.mode === "ready" ? { p_mode: "ready" as const } : {}),
  });
  if (result.error?.message === "Group submissions are still open") return { message: "Wait until the submission window closes." };
  if (result.error?.message === "Group has unfinished marking or verification") return { message: "Finish marking and PDF verification before releasing the group." };
  if (result.error?.code === "PGRST202" || result.error?.code === "42883") return { message: "Bulk release requires the latest database update." };
  if (result.error) return { message: "Could not release the group." };
  revalidatePath("/papers");
  revalidatePath("/dashboard/student");
  return { message: result.data ? `Released ${result.data} results together.` : "There are no new marks to release." };
}
