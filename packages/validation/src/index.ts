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
export const studentOverviewSchema = z.strictObject({
  access: z.enum(["ACTIVE", "RESTRICTED"]),
  papers: z.array(z.strictObject({
    id: z.uuid(),
    assignmentId: z.uuid(),
    title: z.string(),
    deadlineAt: zonedDate,
    lateUntil: zonedDate,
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

export const studentDashboardSchema = z.object({
  role: z.literal("student"),
  records: z.array(z.object({
    id: z.uuid(), title: z.string(), overview: studentOverviewSchema,
    nextClass: z.object({ title: z.string(), startsAt: zonedDate, url: zoomMeetingUrl.catch("") }).nullish(),
  })),
});

export const studentSessionSchema = {
  success: z.object({ accessToken: z.string().min(1) }),
  error: z.object({ code: z.string() }),
};
