import { timingSafeEqual } from "node:crypto";
import { syncNextDriveRecording } from "@/features/recordings/server/drive";

export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.DRIVE_SYNC_SECRET;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return new Response(null, { status: 401 });
  }

  const runs = await Promise.allSettled(Array.from({ length: 4 }, () => syncNextDriveRecording()));
  const failed = runs.filter((run) => run.status === "rejected").length;
  const synced = runs.filter((run) => run.status === "fulfilled" && run.value).length;
  return Response.json({ synced, failed }, { status: failed ? 503 : 200 });
}
