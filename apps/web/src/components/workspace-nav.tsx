"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Bell, BookOpen, FileText, LayoutGrid, MessageSquare, Monitor, PlaySquare, Shield, Wrench, Video, Wallet, Menu, X } from "lucide-react";

type WorkspaceRole = "student" | "teacher" | "marker" | "technical_admin";

export function WorkspaceNav({ role, onNavigate }: { role: WorkspaceRole; onNavigate?: () => void }) {
  const pathname = usePathname();
  const links = [
    { href: `/dashboard/${role}`, label: "Overview", icon: LayoutGrid },
    ...(role === "teacher" ? [{ href: "/teaching", label: "Batches", icon: BookOpen }] : []),
    ...(role === "teacher" || role === "student" ? [
      { href: "/zoom", label: "Zoom", icon: Video },
      { href: "/recordings", label: "Recordings", icon: Video },
      { href: "/videos", label: "Video library", icon: PlaySquare },
      { href: "/payments", label: "Payments", icon: Wallet },
    ] : []),
    ...(role === "teacher" || role === "marker" ? [{ href: "/marker-payments", label: role === "teacher" ? "Marker payments" : "Salary", icon: Wallet }] : []),
    ...(role !== "technical_admin" ? [
      { href: "/papers", label: "Papers", icon: FileText },
      { href: "/messages", label: "Messages", icon: MessageSquare },
    ] : []),
    ...(role === "technical_admin" ? [
      { href: "/administration/security", label: "Security and audit", icon: Shield },
      { href: "/administration/recovery", label: "Recovery requests", icon: MessageSquare },
      { href: "/administration/operations", label: "Operations", icon: Wrench },
      { href: "/batch-deletions", label: "Batch deletions", icon: FileText },
    ] : []),
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/sessions", label: "Sessions", icon: Monitor },
  ];

  return (
    <nav aria-label="Workspace" className="grid min-h-0 auto-rows-max gap-1 overflow-y-auto p-1">
      {links.map(({ href, label, icon: Icon }) => {
        const current = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} aria-current={current ? "page" : undefined} onNavigate={onNavigate}
            className={`inline-flex min-h-11 min-w-0 items-center gap-3 rounded-full px-3 py-2 text-sm font-medium focus-visible:outline-offset-0 ${current ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
            <Icon size={17} aria-hidden className="shrink-0" /><span className="min-w-0 wrap-anywhere">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function WorkspaceMobileMenu({ role, roleLabel, children }: {
  role: WorkspaceRole;
  roleLabel: string;
  children: ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const id = useId();

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) drawer.current?.close();
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  return <>
    <button type="button" className="web-action shrink-0" aria-label="Open navigation"
      aria-haspopup="dialog" aria-controls={id} onClick={() => drawer.current?.showModal()}>
      <Menu size={19} aria-hidden /> Menu
    </button>
    <dialog ref={drawer} id={id} aria-labelledby={heading} className="workspace-drawer"
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="flex h-full min-h-0 flex-col gap-3 px-3 py-4">
        <div className="flex shrink-0 items-center justify-between gap-2 px-2">
          <div className="min-w-0">
            <h2 id={heading} className="text-lg font-semibold">Workspace</h2>
            <p className="wrap-anywhere text-xs text-muted-foreground">{roleLabel} · O/L Mathematics</p>
          </div>
          <button type="button" autoFocus aria-label="Close navigation" className="web-action shrink-0"
            onClick={() => drawer.current?.close()}><X size={18} aria-hidden /></button>
        </div>
        <WorkspaceNav role={role} onNavigate={() => drawer.current?.close()} />
        {children}
      </div>
    </dialog>
  </>;
}
