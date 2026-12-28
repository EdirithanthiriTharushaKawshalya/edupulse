"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, BookOpen, FileText, LayoutGrid, MessageSquare, Monitor, PlaySquare, Shield, Wrench, Video, Wallet } from "lucide-react";

export function WorkspaceNav({ role }: { role: "student" | "teacher" | "marker" | "technical_admin" }) {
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
      { href: "/administration/operations", label: "Operations", icon: Wrench },
      { href: "/batch-deletions", label: "Batch deletions", icon: FileText },
    ] : []),
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/sessions", label: "Sessions", icon: Monitor },
  ];

  return (
    <nav aria-label="Workspace" className="flex gap-1 overflow-x-auto p-1 lg:grid lg:overflow-visible">
      {links.map(({ href, label, icon: Icon }) => {
        const current = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} aria-current={current ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-medium whitespace-nowrap focus-visible:outline-offset-0 lg:gap-3 ${current ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
            <Icon size={17} aria-hidden />{label}
          </Link>
        );
      })}
    </nav>
  );
}
