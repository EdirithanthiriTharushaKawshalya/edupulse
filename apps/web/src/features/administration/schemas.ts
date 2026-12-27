import { z } from "zod";

const time = z.iso.datetime({ offset: true });
const counts = z.number().int().nonnegative();
export const adminDate = new Intl.DateTimeFormat("en-LK", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo",
});
export const adminOverview = z.object({
  checkedAt: time,
  roles: z.array(z.object({ role: z.string(), accounts: counts })),
  storage: z.array(z.object({ bucket: z.string(), files: counts, bytes: counts })),
  lockedAccounts: counts, pendingDeletion: counts, approvedDeletion: counts, openIncidents: counts,
  driveWaiting: counts, driveFailures: counts, driveLastSuccess: time.nullable(),
  backupLastSuccess: time.nullable(), backupLastFailure: time.nullable(), restoreLastSuccess: time.nullable(),
  maintenance: z.object({ title: z.string(), startsAt: time, endsAt: time }).nullable(),
});
export const adminAudit = z.array(z.object({
  id: z.string(), event_code: z.string(), created_at: time, actor: z.string().nullable(), batch: z.string().nullable(),
}));
export const adminSessions = z.array(z.object({
  id: z.uuid(), role_code: z.string(), email: z.string().nullable(), last_activity_at: time, current: z.boolean(),
}));
export const adminOperations = z.object({
  evidence: z.array(z.object({
    id: z.uuid(), kind: z.enum(["BACKUP", "RESTORE_TEST"]), outcome: z.enum(["SUCCEEDED", "FAILED"]),
    completed_at: time, reference: z.string(),
  })),
  maintenance: z.array(z.object({
    id: z.uuid(), title: z.string(), message: z.string(), starts_at: time, ends_at: time, emergency: z.boolean(),
  })),
  incidents: z.array(z.object({
    id: z.uuid(), title: z.string(), severity: z.enum(["CRITICAL", "HIGH", "NORMAL"]),
    reported_at: time, first_response_at: time.nullable(), resolved_at: time.nullable(),
    updates: z.array(z.object({ id: z.uuid(), body: z.string(), created_at: time })),
  })),
});
