"use client";

import { useState } from "react";

export function VideoLessonCard({ title, videoId, teacher = false }: { title: string; videoId: string; teacher?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const [brokenThumbnail, setBrokenThumbnail] = useState(false);
  const encoded = encodeURIComponent(videoId);
  return (
    <article className="h-full min-w-0 overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm">
      {playing ? (
        <iframe className="block aspect-video w-full bg-[#102039]"
          src={`https://www.youtube-nocookie.com/embed/${encoded}?autoplay=1`} title={title}
          referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Play ${title}`}
          className="group relative grid aspect-video w-full place-items-center overflow-hidden bg-[#102039] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
          {!brokenThumbnail && <img src={`https://i.ytimg.com/vi/${encoded}/hqdefault.jpg`} alt="" loading="lazy"
            referrerPolicy="no-referrer" onError={() => setBrokenThumbnail(true)}
            className="absolute inset-0 size-full object-cover" />}
          <span aria-hidden="true" className="relative grid size-14 place-items-center rounded-full bg-[#102039]/90 text-2xl text-white shadow-md group-hover:bg-primary">▶</span>
        </button>
      )}
      <h3 className="px-4 py-3 leading-snug font-semibold wrap-anywhere">
        {playing || teacher ? (
          <a className="rounded-sm hover:underline focus-visible:underline"
            href={`https://www.youtube.com/watch?v=${encoded}`} target="_blank" rel="noreferrer"
            aria-label={`Open ${title} on YouTube (opens in a new tab)`} title="Open on YouTube">{title}</a>
        ) : title}
      </h3>
    </article>
  );
}
