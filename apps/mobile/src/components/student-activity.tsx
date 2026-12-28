"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { z } from "zod";
import type { workspaceContactSchema, workspaceMessageSchema, workspaceNotificationSchema, workspaceClassSchema, studentWorkspaceResponses } from "@edupulse/validation";
import { Button, ClassStatus, EmptyState, FilterBar, FilterSearch, FilterTabs } from "@edupulse/ui";
import { getApiClient } from "@/lib/api/client";

type Contact = z.infer<typeof workspaceContactSchema>;
type Message = z.infer<typeof workspaceMessageSchema>;
type Notice = z.infer<typeof workspaceNotificationSchema>;
type ClassItem = z.infer<typeof workspaceClassSchema>;
type Sessions = z.infer<typeof studentWorkspaceResponses.sessions>;
type Recordings = z.infer<typeof studentWorkspaceResponses.recordings>;
export type ActivityView = "classes" | "recordings" | "messages" | "notifications" | "sessions";
const card = "min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm";
const secondary = "border border-border bg-card text-primary";
const positive = "border border-emerald-200 bg-emerald-100 text-emerald-900";
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
const notificationLabels: Record<string, string> = {
  DIRECT_MESSAGE: "New private message",
  PAPER_RELEASED: "A new lesson paper is available",
  RESULT_RELEASED: "Your paper result has been released",
  ZOOM_RECORDING_AVAILABLE: "A Zoom recording is available",
  ZOOM_CLASS_CHANGED: "A Zoom class was updated",
  ZOOM_CLASS_CANCELLED: "A Zoom class was cancelled",
  ZOOM_REMINDER_1H: "Your Zoom class starts in one hour",
  ZOOM_REMINDER_24H: "Your Zoom class starts within 24 hours",
};

export function StudentActivity({ view, token, onSessionExpired }: {
  view: ActivityView;
  token: string;
  onSessionExpired: () => void;
}) {
  const [past, setPast] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [contact, setContact] = useState<Contact | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [conversation, setConversation] = useState<Message[] | null>(null);
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [classes, setClasses] = useState<ClassItem[] | null>(null);
  const [recordings, setRecordings] = useState<Recordings | null>(null);
  const [sessions, setSessions] = useState<Sessions | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [messageId, setMessageId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const api = getApiClient();
      if (!api) throw new Error("WORKSPACE_UNAVAILABLE");
      setError("");
      if (view === "classes") setClasses(await api.studentWorkspace(token, { action: "classes", past }, controller.signal));
      if (view === "recordings") setRecordings(await api.studentWorkspace(token, { action: "recordings", q: query, page }, controller.signal));
      if (view === "notifications") setNotices(await api.studentWorkspace(token, { action: "inbox" }, controller.signal));
      if (view === "sessions") setSessions(await api.studentWorkspace(token, { action: "sessions" }, controller.signal));
      if (view === "messages") {
        if (contact) setConversation(await api.studentWorkspace(token, {
          action: "conversation", batch: contact.batchId, contact: contact.contactId,
        }, controller.signal));
        else setContacts(await api.studentWorkspace(token, { action: "contacts" }, controller.signal));
      }
    }
    void load().catch((failure: unknown) => {
      if (controller.signal.aborted) return;
      if (failure instanceof Error && failure.message === "SESSION_EXPIRED") onSessionExpired();
      else setError("This section is unavailable. Try refreshing.");
    });
    return () => controller.abort();
  }, [view, token, past, contact, query, page, reload, onSessionExpired]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contact || pending) return;
    const form = event.currentTarget;
    const body = String(new FormData(form).get("body") ?? "");
    const id = messageId || crypto.randomUUID();
    setMessageId(id);
    setPending(true);
    setError("");
    try {
      const api = getApiClient();
      if (!api) throw new Error("WORKSPACE_UNAVAILABLE");
      await api.studentWorkspace(token, { action: "send", batch: contact.batchId, contact: contact.contactId, id, body });
      form.reset();
      setMessageId("");
      setReload((current) => current + 1);
    } catch (failure) {
      if (failure instanceof Error && failure.message === "SESSION_EXPIRED") onSessionExpired();
      else setError("The message could not be sent. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function updateItem(action: "seen" | "endSession", id: string) {
    setPending(true);
    setError("");
    try {
      const api = getApiClient();
      if (!api) throw new Error("WORKSPACE_UNAVAILABLE");
      await api.studentWorkspace(token, { action, id });
      setReload((current) => current + 1);
    } catch (failure) {
      if (failure instanceof Error && failure.message === "SESSION_EXPIRED") onSessionExpired();
      else setError(action === "seen" ? "The notification could not be updated." : "The session could not be ended.");
    } finally {
      setPending(false);
    }
  }

  return <section className="grid gap-3">
    {error && <p role="alert" className="rounded-xl bg-red-100 p-3 text-sm text-red-900">{error}</p>}
    <div className="flex flex-wrap items-center gap-2">
      {view === "classes" && <FilterTabs aria-label="Class views">
        <button type="button" aria-pressed={!past} onClick={() => { if (past) { setPast(false); setClasses(null); } }}>Upcoming</button>
        <button type="button" aria-pressed={past} onClick={() => { if (!past) { setPast(true); setClasses(null); } }}>History</button>
      </FilterTabs>}
      <Button className={secondary} onClick={() => setReload((current) => current + 1)} disabled={pending}>Refresh</Button>
    </div>
    {view === "classes" && (classes?.length ? classes.map((item) => <article key={item.id} className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted-foreground">{item.batch}</p><ClassStatus state={item.state} /></div>
      <h2 className="mt-1 break-words font-semibold">{item.title}</h2>
      <time dateTime={item.starts_at} className="text-sm text-muted-foreground">{date.format(new Date(item.starts_at))}</time>
      {item.meeting_url && <a className="mt-3 flex min-h-11 w-fit items-center rounded-full bg-emerald-100 px-4 text-sm font-semibold text-emerald-900" href={item.meeting_url} target="_blank" rel="noreferrer">Join Zoom</a>}
    </article>) : !error && (classes ? <EmptyState>No classes in this view.</EmptyState> : <p>Loading classes…</p>))}
    {view === "recordings" && <>
      <FilterBar role="search" aria-label="Class recordings" submitLabel="Search" onSubmit={(event) => {
        event.preventDefault();
        const next = String(new FormData(event.currentTarget).get("q") ?? "").trim();
        if (next !== query || page !== 1) { setQuery(next); setPage(1); setRecordings(null); }
      }}>
        <FilterSearch label="Class recordings" placeholder="Search recordings" maxLength={120} defaultValue={query} />
      </FilterBar>
      {recordings?.items.length ? recordings.items.map((item) => <article key={item.id} className={card}>
        <p className="text-sm text-muted-foreground">{item.batch} · {date.format(new Date(item.starts_at))}</p>
        <h2 className="mt-1 break-words font-semibold">{item.title}</h2>
        {item.description && <p className="mt-2 break-words text-sm">{item.description}</p>}
        <a className="mt-3 flex min-h-11 w-fit items-center rounded-full bg-emerald-100 px-4 text-sm font-semibold text-emerald-900" href={item.url} target="_blank" rel="noreferrer">Watch recording</a>
      </article>) : !error && (recordings ? <EmptyState>No recordings found.</EmptyState> : <p>Loading recordings…</p>)}
      {(page > 1 || recordings?.hasNext) && <nav aria-label="Recording pages" className="flex flex-wrap items-center gap-2">
        {page > 1 && <Button className={secondary} onClick={() => { setPage(page - 1); setRecordings(null); }}>Previous</Button>}
        <span className="text-sm">Page {page}</span>
        {recordings?.hasNext && <Button className={secondary} onClick={() => { setPage(page + 1); setRecordings(null); }}>Next</Button>}
      </nav>}
    </>}
    {view === "notifications" && (notices?.length ? notices.map((notice) => <article key={notice.id} className={card}>
      <h2 className="break-words font-semibold">{notice.title ?? notificationLabels[notice.code] ?? notice.code.replaceAll("_", " ")}</h2>
      <time dateTime={notice.createdAt} className="text-sm text-muted-foreground">{date.format(new Date(notice.createdAt))}</time>
      {notice.startsAt && notice.endsAt && <p className="mt-2 text-sm">{date.format(new Date(notice.startsAt))} to {date.format(new Date(notice.endsAt))}</p>}
      {notice.body && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{notice.body}</p>}
      {!notice.readAt && <Button className={`mt-3 ${positive}`} disabled={pending} onClick={() => updateItem("seen", notice.id)}>Mark as read</Button>}
    </article>) : !error && (notices ? <EmptyState>You have no notifications.</EmptyState> : <p>Loading notifications…</p>))}
    {view === "sessions" && (sessions?.length ? sessions.map((session) => <article key={session.id} className={card}>
      <h2 className="font-semibold">{session.current ? "Current session" : "Other session"}</h2>
      <p className="text-sm text-muted-foreground">Last activity {date.format(new Date(session.lastActivity))}</p>
      {!session.current && <Button className="mt-3 border border-red-200 bg-red-100 text-red-900" disabled={pending}
        onClick={() => updateItem("endSession", session.id)}>End this session</Button>}
    </article>) : !error && (sessions ? <EmptyState>No sessions available.</EmptyState> : <p>Loading sessions…</p>))}
    {view === "messages" && (contact ? <article className={card}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h2 className="break-words font-semibold">{contact.contact}</h2><p className="text-sm text-muted-foreground">{contact.batch}</p></div>
        <Button className={secondary} disabled={pending} onClick={() => { setContact(null); setConversation(null); setMessageId(""); }}>Contacts</Button>
      </div>
      {conversation?.length ? <ol aria-label="Recent messages" className="my-4 grid max-h-80 gap-2 overflow-auto">
        {conversation.map((message) => <li key={message.id} className={`max-w-[90%] rounded-xl px-3 py-2 ${message.mine ? "justify-self-end bg-primary text-primary-foreground" : "bg-muted"}`}>
          <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>
          <time dateTime={message.createdAt} className="text-xs opacity-80">{date.format(new Date(message.createdAt))}</time>
        </li>)}
      </ol> : !error && (conversation ? <EmptyState className="my-3">No messages yet.</EmptyState> : <p className="my-3 text-sm">Loading conversation…</p>)}
      {conversation && <form onSubmit={send} className="grid gap-2">
        <label className="grid gap-1 text-sm font-medium">Message<textarea name="body" maxLength={2000} required disabled={pending}
          onChange={() => setMessageId("")} className="min-h-20 rounded-xl border border-border p-3" /></label>
        <Button type="submit" disabled={pending} className={`w-fit ${positive}`}>Send message</Button>
      </form>}
    </article> : contacts.length ? contacts.map((item) => <button type="button" className={`${card} text-left hover:bg-muted`} key={`${item.batchId}:${item.contactId}`} onClick={() => setContact(item)}>
      <span className="block break-words font-semibold">{item.contact}</span>
      <span className="text-sm text-muted-foreground">{item.batch}</span>
    </button>) : !error && <EmptyState>No contacts to display.</EmptyState>)}
  </section>;
}
