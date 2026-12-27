import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createAdminSupabase } from "@/lib/supabase/server";

const permission = z.object({
  id: z.string(), type: z.string(), role: z.string(), emailAddress: z.string().optional(),
});
const permissionPage = z.object({
  permissions: z.array(permission).default([]), nextPageToken: z.string().optional(),
});
const fileMetadata = z.object({
  ownedByMe: z.boolean(), mimeType: z.string(), trashed: z.boolean(),
  parents: z.array(z.string()).default([]),
  downloadRestrictions: z.object({
    itemDownloadRestriction: z.object({ restrictedForReaders: z.boolean().optional() }).optional(),
  }).optional(),
});
const claim = z.object({ fileId: z.string().regex(/^[A-Za-z0-9_-]{10,150}$/), emails: z.array(z.string()) });

async function driveClient() {
  const clientId = process.env.DRIVE_CLIENT_ID;
  const clientSecret = process.env.DRIVE_CLIENT_SECRET;
  const refreshToken = process.env.DRIVE_REFRESH_TOKEN;
  const folderId = process.env.DRIVE_RECORDINGS_FOLDER_ID;
  if (!clientId || !clientSecret || !refreshToken || !folderId) throw new Error("Drive is not configured");

  const signal = AbortSignal.timeout(40_000);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", cache: "no-store", signal,
    body: new URLSearchParams({
      client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token",
    }),
  });
  if (!response.ok) throw new Error("Drive authorization failed");
  const { access_token: token } = z.object({ access_token: z.string() }).parse(await response.json());
  async function request(path: string, method = "GET", body?: object) {
    const result = await fetch(`https://www.googleapis.com/drive/v3/files/${path}`, {
      method, cache: "no-store", signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!result.ok && !(method === "DELETE" && result.status === 404)) throw new Error("Drive operation failed");
    return method === "DELETE" ? undefined : result.json();
  }

  async function permissions(id: string) {
    const entries: z.infer<typeof permission>[] = [];
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({ fields: "nextPageToken,permissions(id,type,role,emailAddress)", pageSize: "100" });
      if (pageToken) query.set("pageToken", pageToken);
      const page = permissionPage.parse(await request(`${id}/permissions?${query}`));
      entries.push(...page.permissions);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return entries;
  }

  async function metadata(id: string) {
    return fileMetadata.parse(await request(`${id}?fields=ownedByMe,mimeType,trashed,parents,downloadRestrictions`));
  }

  return { folderId, request, permissions, metadata, token };
}

export async function validateDriveRecording(fileId: string) {
  const drive = await driveClient();
  const file = await drive.metadata(fileId);
  const folder = await drive.metadata(drive.folderId);
  if (!folder.ownedByMe || folder.trashed || folder.mimeType !== "application/vnd.google-apps.folder"
    || !file.ownedByMe || file.trashed || !file.mimeType.startsWith("video/") || !file.parents.includes(drive.folderId)) {
    return false;
  }
  const [folderPermissions, filePermissions] = await Promise.all([
    drive.permissions(drive.folderId), drive.permissions(fileId),
  ]);
  return folderPermissions.every(({ role }) => role === "owner") &&
    filePermissions.every(({ role, type }) => role === "owner" || (role === "reader" && type === "user"));
}

export async function syncNextDriveRecording() {
  const db = createAdminSupabase();
  const leaseId = randomUUID();
  const response = await db.rpc("claim_drive_recording", { p_lease_id: leaseId });
  if (response.error) throw new Error("Could not claim Drive recording");
  if (!response.data) return false;
  let succeeded = false;
  try {
    const { fileId, emails } = claim.parse(response.data);
    const drive = await driveClient();
    const file = await drive.metadata(fileId);
    if (!file.ownedByMe) throw new Error("Drive recording owner changed");
    const eligible = new Set(file.trashed || !file.parents.includes(drive.folderId) ? [] : emails);
    const permissions = await drive.permissions(fileId);
    for (const entry of permissions) {
      if (entry.role === "owner") continue;
      if (entry.type === "user" && entry.role === "reader" && entry.emailAddress &&
         eligible.delete(entry.emailAddress.toLowerCase())) continue;
      await drive.request(`${fileId}/permissions/${encodeURIComponent(entry.id)}`, "DELETE");
    }
    if (emails.length && !file.trashed && file.parents.includes(drive.folderId)) {
      const folderPermissions = await drive.permissions(drive.folderId);
      if (folderPermissions.some(({ role }) => role !== "owner")) throw new Error("Recording folder is shared");
      if (!file.downloadRestrictions?.itemDownloadRestriction?.restrictedForReaders) {
        await drive.request(fileId, "PATCH", {
          downloadRestrictions: { itemDownloadRestriction: { restrictedForReaders: true } },
        });
      }
      for (const emailAddress of eligible) {
        await drive.request(`${fileId}/permissions?sendNotificationEmail=false`, "POST", {
          type: "user", role: "reader", emailAddress,
        });
      }
    }
    succeeded = true;
  } finally {
    const result = await db.rpc("finish_drive_recording", { p_lease_id: leaseId, p_retry: !succeeded });
    if (result.error) throw new Error("Could not release Drive recording lease");
  }
  return true;
}

export async function createDriveRecordingUpload(name: string, mimeType: string, bytes: number, origin: string) {
  const drive = await driveClient();
  const folder = await drive.metadata(drive.folderId);
  if (!folder.ownedByMe || folder.trashed || folder.mimeType !== "application/vnd.google-apps.folder"
    || (await drive.permissions(drive.folderId)).some(({ role }) => role !== "owner")) {
    throw new Error("Recording folder must be private");
  }
  const response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${drive.token}`, "Content-Type": "application/json",
      "X-Upload-Content-Type": mimeType, "X-Upload-Content-Length": String(bytes), Origin: origin,
    },
    body: JSON.stringify({
      name, mimeType, parents: [drive.folderId],
      downloadRestrictions: { itemDownloadRestriction: { restrictedForReaders: true } },
    }),
  });
  const location = response.headers.get("location");
  if (!response.ok || !location) throw new Error("Could not start Drive upload");
  const url = new URL(location);
  if (!["https://www.googleapis.com", "https://upload.drive.google.com"].includes(url.origin)
    || url.username || url.password || !url.searchParams.has("upload_id")) {
    throw new Error("Unexpected upload endpoint");
  }
  return url.toString();
}
