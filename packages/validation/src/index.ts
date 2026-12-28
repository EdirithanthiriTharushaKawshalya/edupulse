import { z } from "zod";

export const apiStatusSchema = z.strictObject({
  service: z.literal("edupulse"),
  apiVersion: z.literal(1),
});

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function apiOriginSchema(allowHttpLoopback = false) {
  return z.url().refine((value) => {
    const url = new URL(value);
    const transportAllowed = url.protocol === "https:"
      || (allowHttpLoopback && url.protocol === "http:" && loopback.has(url.hostname));
    return transportAllowed && !url.username && !url.password
      && url.pathname === "/" && !url.search && !url.hash;
  }, "Expected an HTTPS origin").transform((value) => new URL(value).origin);
}

const zonedDate = z.iso.datetime({ offset: true });
export const groupSubmissionStateSchema = z.enum(["OPEN", "PENDING_VERIFICATION", "FINALIZED", "REJECTED_FINAL"]);
export const studentOverviewSchema = z.strictObject({
  access: z.enum(["ACTIVE", "RESTRICTED"]),
  papers: z.array(z.strictObject({
    id: z.uuid(),
    assignmentId: z.uuid(),
    title: z.string(),
    deadlineAt: zonedDate,
    lateUntil: zonedDate,
    groupSubmissionState: groupSubmissionStateSchema.optional(),
  })).max(10),
  releasedResults: z.array(z.strictObject({
    id: z.uuid(),
    title: z.string(),
    releasedAt: zonedDate,
    earnedHundredths: z.number().int().nonnegative(),
    availableHundredths: z.number().int().positive(),
  })).max(10),
});

export const maxSubmissionBytes = 25 * 1024 * 1024;

export function validatePdfEnvelope(input: Uint8Array, totalBytes = input.byteLength) {
  if (totalBytes < 8 || totalBytes > maxSubmissionBytes) throw new Error("PDF exceeds the permitted size or is empty.");
  if (!/^%PDF-[12]\.\d$/.test(new TextDecoder().decode(input.subarray(0, 8)))) {
    throw new Error("The file must have a PDF header.");
  }
}

export const submissionIntentSchema = z.strictObject({
  assetId: z.uuid(),
  uploadUrl: z.url().refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.hash
      && /^\/storage\/v1\/object\/upload\/sign\/edu-quarantine\/[0-9a-f-]+\.pdf$/.test(url.pathname)
      && Boolean(url.searchParams.get("token"));
  }),
  state: z.literal("QUARANTINE"),
});

export const zoomMeetingUrl = z.string().refine((value) => {
  let link: URL;
  try {
    link = new URL(value);
  } catch {
    return false;
  }
  return link.protocol === "https:" && (link.hostname === "zoom.us" || link.hostname.endsWith(".zoom.us"))
    && !link.username && !link.password && !link.port && /^\/j\/\d+\/?$/.test(link.pathname);
}, "Use an HTTPS Zoom meeting link.");

export const youtubeVideoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/);
export const videoLibraryPageSize = 24;
export const videoLibraryQuery = z.object({
  q: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export const videoBatch = z.object({ id: z.uuid(), name: z.string() });
const videoItem = z.object({ id: z.uuid(), title: z.string(), video_id: youtubeVideoId });
export const studentVideoLibrary = z.object({
  items: z.array(videoItem).max(videoLibraryPageSize + 1),
  driveItems: z.array(z.lazy(() => driveLesson)).max(videoLibraryPageSize + 1).default([]),
});
export const teacherVideoLibrary = z.object({
  batches: z.array(videoBatch),
  items: z.array(videoItem.extend({ published_at: z.iso.datetime({ offset: true }).nullable(), batches: z.array(videoBatch) })).max(videoLibraryPageSize + 1),
});

export function parseYoutubeVideoId(value: string): string | undefined {
  if (youtubeVideoId.safeParse(value).success) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return;
    const id = url.hostname === "youtu.be" ? /^\/([^/]+)\/?$/.exec(url.pathname)?.[1]
      : ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname) && url.pathname === "/watch"
        ? url.searchParams.get("v") : undefined;
    if (typeof id === "string" && youtubeVideoId.safeParse(id).success) return id;
  } catch {
    return;
  }
}

export function youtubeEmbedUrl(videoId: string) {
  return new URL(`/embed/${youtubeVideoId.parse(videoId)}`, "https://www.youtube-nocookie.com").toString();
}

export function parseDriveRecordingId(value: string) {
  try {
    const url = new URL(value);
    if (url.origin !== "https://drive.google.com" || url.username || url.password) return null;
    const fileId = /^\/file\/d\/([A-Za-z0-9_-]{10,150})\/view\/?$/.exec(url.pathname)?.[1];
    return fileId ?? null;
  } catch {
    return null;
  }
}

export const recordingUrl = z.string().refine((value) => parseDriveRecordingId(value) !== null,
  "Use a Google Drive video file link.");

export const zoomRecordingUrl = z.string().refine((value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && !url.password
      && (url.hostname === "zoom.us" || url.hostname.endsWith(".zoom.us"))
      && /^\/rec\/(share|play)\/[^/]+/.test(url.pathname);
  } catch {
    return false;
  }
}, "Use a Zoom recording share link.");

export const driveLesson = z.object({
  id: z.uuid(), title: z.string(), billing_month: z.iso.date(), url: recordingUrl,
});

export const attendanceStatus = z.enum(["PRESENT", "ABSENT", "EXCUSED", "NOT_APPLICABLE"]);

export const studentDashboardSchema = z.object({
  role: z.literal("student"),
  records: z.array(z.object({
    id: z.uuid(), title: z.string(), overview: studentOverviewSchema,
    nextClass: z.object({ title: z.string(), startsAt: zonedDate, url: zoomMeetingUrl.catch(""),
      isLive: z.boolean().default(false) }).nullish(),
    lessons: z.array(z.object({ id: z.uuid(), title: z.string(), video_id: youtubeVideoId })).default([]),
    driveLessons: z.array(driveLesson).default([]),
    recordings: z.array(z.object({ id: z.uuid(), title: z.string(), description: z.string().nullable(),
      url: zoomRecordingUrl.catch(""), installment: z.number().int().min(1).max(4).nullish(), starts_at: zonedDate })).default([]),
    payments: z.array(z.object({ id: z.uuid(), installment: z.number().int(), cents: z.number().int(),
      due_at: zonedDate, grace_ends_at: zonedDate, paid_on: z.iso.date().nullable() })).default([]),
    attendance: z.object({ percent: z.number().min(0).max(100).nullable(), history: z.array(z.object({
      id: z.uuid(), title: z.string(), starts_at: zonedDate, status: attendanceStatus,
    })) }).nullish(),
    classHistory: z.array(z.object({ id: z.uuid(), title: z.string(), starts_at: zonedDate,
      status: z.enum(["CANCELLED", "FINISHED"]) })).default([]),
  })),
});

export const studentSessionSchema = {
  success: z.object({ accessToken: z.string().min(1) }),
  error: z.object({ code: z.string() }),
};

export const workspaceContactSchema = z.object({
  batchId: z.uuid(), batch: z.string(), contactId: z.uuid(), contact: z.string(),
  role: z.enum(["teacher", "student", "marker"]),
});
export const workspaceMessageSchema = z.object({
  id: z.uuid(), body: z.string(), createdAt: zonedDate, mine: z.boolean(),
});
export const workspaceNotificationSchema = z.object({
  id: z.uuid(), code: z.string(), createdAt: zonedDate, readAt: zonedDate.nullable(),
  title: z.string().nullish(), body: z.string().nullish(),
  startsAt: zonedDate.nullish(), endsAt: zonedDate.nullish(),
});
export const workspaceClassSchema = z.object({
  id: z.uuid(), title: z.string(), batch: z.string(), starts_at: zonedDate,
  state: z.enum(["UPCOMING", "LIVE", "FINISHED", "CANCELLED"]), meeting_url: zoomMeetingUrl.nullable().catch(null),
});
export const workspaceRecordingSchema = z.object({
  id: z.uuid(), title: z.string(), batch: z.string(), description: z.string().nullable(),
  url: zoomRecordingUrl, starts_at: zonedDate,
});

export const workspacePaperGroupSchema = z.object({ id: z.uuid(), title: z.string(), batch: z.string() });
export const workspacePaperSchema = z.object({
  id: z.uuid(), title: z.string(), batch: z.string(), lesson_group_id: z.uuid().nullish(),
  instructions: z.string().nullish(), deadline: zonedDate, late_until: zonedDate,
  can_submit: z.boolean(), accepted: zonedDate.nullable(), eligibility: z.string().nullable(),
  pending_scan: z.boolean().default(false), score_hundredths: z.number().nullable(),
  available_hundredths: z.number().nullable(), released_at: zonedDate.nullable(), feedback: z.string().nullable(),
});
export function finalizedGroupSubmissionState(
  paper: { lesson_group_id?: string | null; accepted: string | null; pending_scan: boolean },
  uploadState?: string,
) {
  if (uploadState === "FINALIZED" || uploadState === "PENDING_VERIFICATION" || uploadState === "REJECTED_FINAL") return uploadState;
  if (paper.lesson_group_id && paper.accepted) return "FINALIZED";
  if (paper.lesson_group_id && paper.pending_scan) return "PENDING_VERIFICATION";
}
export const workspaceUploadStates = z.record(z.uuid(), z.enum([...groupSubmissionStateSchema.options, "ACCESS_RESTRICTED", "WINDOW_CLOSED", "REPLACEMENT_LOCKED"]));
export const workspaceSessionSchema = z.object({ id: z.uuid(), lastActivity: zonedDate, current: z.boolean() });
export const workspacePapersSchema = z.object({
  items: z.array(workspacePaperSchema), uploadStates: workspaceUploadStates,
});

export const studentWorkspaceCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("inbox") }),
  z.strictObject({ action: z.literal("paperGroups") }),
  z.strictObject({ action: z.literal("papers"), group: z.uuid().nullable() }),
  z.strictObject({ action: z.literal("sessions") }),
  z.strictObject({ action: z.literal("endSession"), id: z.uuid() }),
  z.strictObject({ action: z.literal("seen"), id: z.uuid() }),
  z.strictObject({ action: z.literal("contacts") }),
  z.strictObject({ action: z.literal("conversation"), batch: z.uuid(), contact: z.uuid() }),
  z.strictObject({
    action: z.literal("send"), batch: z.uuid(), contact: z.uuid(), id: z.uuid(),
    body: z.string().trim().min(1).max(2000),
  }),
  z.strictObject({ action: z.literal("classes"), past: z.boolean() }),
  z.strictObject({ action: z.literal("recordings"), ...videoLibraryQuery.shape }),
]);
export type StudentWorkspaceCommand = z.input<typeof studentWorkspaceCommand>;

export const studentWorkspaceResponses = {
  inbox: z.array(workspaceNotificationSchema),
  paperGroups: z.array(workspacePaperGroupSchema),
  papers: workspacePapersSchema,
  sessions: z.array(workspaceSessionSchema),
  endSession: z.undefined(),
  contacts: z.array(workspaceContactSchema),
  conversation: z.array(workspaceMessageSchema),
  classes: z.array(workspaceClassSchema),
  recordings: z.object({ items: z.array(workspaceRecordingSchema), hasNext: z.boolean() }),
  seen: z.undefined(),
  send: z.undefined(),
};
