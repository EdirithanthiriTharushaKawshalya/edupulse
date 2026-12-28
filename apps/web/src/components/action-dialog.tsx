"use client";

import { useId, useRef, type ReactNode } from "react";
import { CalendarClock, Pencil, Plus, Trash2, X } from "lucide-react";

const icons = { edit: Pencil, date: CalendarClock, add: Plus, remove: Trash2 };

export function ActionDialog({ label, title, icon, tone = "neutral", children }: {
  label: string;
  title?: string;
  icon: keyof typeof icons;
  tone?: "neutral" | "positive" | "danger";
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const Icon = icons[icon];

  return <>
    <button type="button" className="web-action" data-tone={tone} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <Icon size={16} aria-hidden />{label}
    </button>
    <dialog ref={dialog} aria-labelledby={heading} className="web-dialog">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 id={heading} className="break-words text-xl font-semibold tracking-tight">{title ?? label}</h2>
        <button type="button" className="web-action shrink-0" aria-label="Close dialog" autoFocus onClick={() => dialog.current?.close()}>
          <X size={18} aria-hidden />
        </button>
      </div>
      {children}
    </dialog>
  </>;
}
