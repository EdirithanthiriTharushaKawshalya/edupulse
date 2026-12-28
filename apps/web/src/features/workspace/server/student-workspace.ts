import "server-only";

import { z } from "zod";
import {
  studentWorkspaceCommand, videoLibraryPageSize, workspaceClassSchema, workspaceContactSchema,
  workspaceMessageSchema, workspaceNotificationSchema, workspacePaperGroupSchema, workspacePaperSchema,
  workspaceRecordingSchema, workspaceSessionSchema, workspaceUploadStates, zoomRecordingUrl,
} from "@edupulse/validation";
import { createAdminSupabase } from "@/lib/supabase/server";

export async function runStudentWorkspaceCommand(
  actor: { id: string; sessionId: string; role: string },
  command: z.output<typeof studentWorkspaceCommand>,
) {
  if (actor.role !== "student") return { status: 403, body: { code: "FORBIDDEN" } };
  const admin = createAdminSupabase();
  const identity = { p_user_id: actor.id, p_session_id: actor.sessionId };
  const unavailable = { status: 503, body: { code: "WORKSPACE_UNAVAILABLE" } };
  const rejected = { status: 409, body: { code: "WORKSPACE_ACTION_REJECTED" } };

  switch (command.action) {
    case "paperGroups": {
      const result = await admin.rpc("paper_lesson_groups_for_actor", identity);
      const parsed = z.array(workspacePaperGroupSchema).safeParse(result.data);
      return result.error || !parsed.success ? unavailable : { status: 200, body: parsed.data };
    }
    case "papers": {
      const [result, availability] = await Promise.all([
        admin.rpc("grouped_paper_work_queue", { ...identity, p_lesson: command.group }),
        admin.rpc("student_paper_upload_states", identity),
      ]);
      const parsed = z.array(workspacePaperSchema).safeParse(result.data);
      const states = workspaceUploadStates.safeParse(availability.data);
      if (result.error || !parsed.success) return unavailable;
      const items = parsed.data.filter((item) => (item.lesson_group_id ?? null) === command.group);
      return { status: 200, body: { items, uploadStates: states.success ? states.data : {} } };
    }
    case "sessions": {
      const result = await admin.rpc("list_web_sessions", identity);
      const parsed = z.array(workspaceSessionSchema).safeParse(result.data);
      return result.error || !parsed.success ? unavailable : { status: 200, body: parsed.data };
    }
    case "endSession": {
      if (command.id === actor.sessionId) return rejected;
      const result = await admin.rpc("revoke_web_session", { p_user_id: actor.id, p_session_id: command.id });
      return result.error ? rejected : { status: 204 };
    }
    case "inbox": {
      const result = await admin.rpc("web_notifications", identity);
      const parsed = z.array(workspaceNotificationSchema).safeParse(result.data);
      return result.error || !parsed.success ? unavailable : { status: 200, body: parsed.data };
    }
    case "seen": {
      const result = await admin.rpc("mark_web_notification_seen", { ...identity, p_notification_id: command.id });
      return result.error || !result.data ? rejected : { status: 204 };
    }
    case "contacts": {
      const result = await admin.rpc("message_contacts", identity);
      const parsed = z.array(workspaceContactSchema).safeParse(result.data);
      return result.error || !parsed.success ? unavailable : { status: 200, body: parsed.data };
    }
    case "conversation": {
      const result = await admin.rpc("read_direct_messages", {
        ...identity, p_batch_id: command.batch, p_contact: command.contact,
      });
      const parsed = z.array(workspaceMessageSchema).safeParse(result.data);
      return result.error || !parsed.success ? rejected : { status: 200, body: parsed.data };
    }
    case "send": {
      const result = await admin.rpc("send_direct_message", {
        ...identity, p_batch_id: command.batch, p_contact: command.contact, p_id: command.id, p_body: command.body,
      });
      return result.error ? rejected : { status: 204 };
    }
    case "classes": {
      const result = await admin.rpc("student_zoom_schedule", { ...identity, p_past: command.past });
      const parsed = z.array(workspaceClassSchema).safeParse(result.data);
      return result.error || !parsed.success ? unavailable : { status: 200, body: parsed.data };
    }
    case "recordings": {
      const result = await admin.rpc("zoom_recording_library", {
        ...identity, p_query: command.q, p_offset: (command.page - 1) * videoLibraryPageSize,
        p_missing: false, p_batch: null, p_class: null,
      });
      const rows = z.array(workspaceRecordingSchema.extend({ url: z.string().nullable() })).safeParse(result.data);
      if (result.error || !rows.success) return unavailable;
      const items = rows.data.slice(0, videoLibraryPageSize).flatMap((item) => {
        const url = zoomRecordingUrl.safeParse(item.url);
        return url.success ? [{ ...item, url: url.data }] : [];
      });
      return { status: 200, body: { items, hasNext: rows.data.length > videoLibraryPageSize } };
    }
  }
}
