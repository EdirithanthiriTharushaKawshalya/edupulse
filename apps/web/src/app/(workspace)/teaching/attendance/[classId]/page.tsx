import { EmptyState } from "@edupulse/ui";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { attendanceStatus } from "@edupulse/validation";
import { WorkspaceHeading } from "@/components/workspace";
import { AttendanceForm } from "@/components/attendance-forms";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const attendance = z.object({
  title: z.string(),
  roster: z.array(z.object({ id: z.uuid(), email: z.string().nullable(), status: attendanceStatus.nullable() })),
});

export default async function ClassAttendance({ params }: { params: Promise<{ classId: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role !== "teacher") redirect(`/dashboard/${actor.role}`);
  const classId = z.uuid().safeParse((await params).classId);
  if (!classId.success) notFound();
  const result = await createAdminSupabase().rpc("teacher_class_attendance", {
    p_user_id: actor.id, p_session_id: actor.sessionId, p_class_id: classId.data,
  });
  const parsed = attendance.safeParse(result.data);
  if (!result.error && !result.data) notFound();

  return <section className="max-w-3xl">
    <WorkspaceHeading>Class attendance</WorkspaceHeading>
    {result.error || !parsed.success ? <p role="alert">The class roster is unavailable.</p> : <>
      <h2 className="mb-4 text-xl font-semibold">{parsed.data.title}</h2>
      {parsed.data.roster.length
        ? <AttendanceForm classId={classId.data} roster={parsed.data.roster} />
        : <EmptyState>No students are enrolled in this batch.</EmptyState>}
    </>}
  </section>;
}
