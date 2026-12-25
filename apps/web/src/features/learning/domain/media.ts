import { z } from "zod";

export const youtubeVideoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/);

export function youtubeEmbedUrl(videoId: string) {
  return new URL(`/embed/${youtubeVideoId.parse(videoId)}`, "https://www.youtube-nocookie.com").toString();
}

export { zoomMeetingUrl } from "@edupulse/validation";
