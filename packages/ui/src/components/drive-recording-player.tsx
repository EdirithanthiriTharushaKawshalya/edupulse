"use client";

import { useState } from "react";

export function DriveRecordingPlayer({ url, title }: { url: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  const id = /^https:\/\/drive[.]google[.]com\/file\/d\/([A-Za-z0-9_-]{10,150})\/view$/.exec(url)?.[1];
  if (!id) return null;

  return playing ? (
    <div className="mt-3">
      <iframe src={`https://drive.google.com/file/d/${id}/preview`} title={title}
        className="aspect-video w-full rounded-lg bg-black"
        sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
        referrerPolicy="no-referrer" allowFullScreen />
      <p className="mt-2 text-sm text-muted-foreground">
        If access is denied, sign in to Google with your registered account and reload this page.
        Embedded playback may require third-party cookies for Google Drive.
      </p>
    </div>
  ) : (
    <button type="button" onClick={() => setPlaying(true)}
      className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
      Watch {title}
    </button>
  );
}
