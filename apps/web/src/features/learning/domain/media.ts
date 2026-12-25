import { z } from "zod";

export const youtubeVideoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/);

export function youtubeEmbedUrl(videoId: string) {
  return new URL(`/embed/${youtubeVideoId.parse(videoId)}`, "https://www.youtube-nocookie.com").toString();
}

export const zoomMeetingUrl = z.url().refine((value) => {
  const link = new URL(value);
  return link.protocol === "https:" && (link.hostname === "zoom.us" || link.hostname.endsWith(".zoom.us"))
    && !link.username && !link.password && !link.port && /^\/j\/\d+\/?$/.test(link.pathname);
}, "Use an HTTPS Zoom meeting link.");
