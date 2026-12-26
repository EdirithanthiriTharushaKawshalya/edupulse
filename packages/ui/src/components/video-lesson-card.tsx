"use client";

import { useState } from "react";

export function VideoLessonCard({ title, videoId, teacher = false }: { title: string; videoId: string; teacher?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const [brokenThumbnail, setBrokenThumbnail] = useState(false);
  const encoded = encodeURIComponent(videoId);
  return (
    <div className="min-w-0">
      {playing ? (
        <iframe className="aspect-video w-full rounded-lg bg-[#102039]"
          src={`https://www.youtube-nocookie.com/embed/${encoded}?autoplay=1`} title={title}
          referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Play ${title}`}
          className="group relative grid aspect-video w-full place-items-center overflow-hidden rounded-lg bg-[#102039] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          {!brokenThumbnail && <img src={`https://i.ytimg.com/vi/${encoded}/hqdefault.jpg`} alt="" loading="lazy"
            referrerPolicy="no-referrer" onError={() => setBrokenThumbnail(true)}
            className="absolute inset-0 size-full object-cover" />}
          <span aria-hidden="true" className="relative grid size-14 place-items-center rounded-full bg-[#102039]/90 text-2xl text-white shadow-md group-hover:bg-primary">▶</span>
        </button>
      )}
      <h3 className="mt-3 break-words font-semibold">{title}</h3>
      {(playing || teacher) && <a className="inline-flex min-h-11 items-center text-sm text-primary underline"
        href={`https://www.youtube.com/watch?v=${encoded}`} target="_blank" rel="noreferrer">Open on YouTube</a>}
    </div>
  );
}
