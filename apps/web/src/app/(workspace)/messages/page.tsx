import { EmptyState } from "@edupulse/ui";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ConversationRefresh, MessageComposer } from "@/components/communication-forms";
import { WorkspaceHeading } from "@/components/workspace";
import { requireWorkspaceActor } from "@/lib/auth/workspace-actor";
import { createAdminSupabase } from "@/lib/supabase/server";

const contactsSchema = z.array(z.object({
  batchId: z.uuid(), batch: z.string(), contactId: z.uuid(), contact: z.string(),
  role: z.enum(["teacher", "student", "marker"]),
}));
const messagesSchema = z.array(z.object({
  id: z.uuid(), body: z.string(), createdAt: z.iso.datetime({ offset: true }), mine: z.boolean(),
}));
const time = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
const panel = "min-w-0 rounded-2xl border border-border bg-card p-5 shadow-sm";

export default async function Messages({ searchParams }: { searchParams: Promise<{ batch?: string; contact?: string }> }) {
  const actor = await requireWorkspaceActor();
  if (actor.role === "technical_admin") redirect("/dashboard/technical_admin");
  const admin = createAdminSupabase();
  const scope = { p_user_id: actor.id, p_session_id: actor.sessionId };
  const result = await admin.rpc("message_contacts", scope);
  const parsed = contactsSchema.safeParse(result.data);
  const available = !result.error && parsed.success;
  const contacts = available ? parsed.data : [];
  const { batch, contact } = await searchParams;
  const selected = contacts.find((item) => item.batchId === batch && item.contactId === contact);
  const response = selected ? await admin.rpc("read_direct_messages", {
    ...scope, p_batch_id: selected.batchId, p_contact: selected.contactId,
  }) : null;
  const messages = messagesSchema.safeParse(response?.data);

  return <section>
    <WorkspaceHeading>Messages</WorkspaceHeading>
    {!available ? <p role="alert">{result.error?.code === "PGRST202"
      ? "Messages require the teacher communications database update."
      : "Messages are unavailable."}</p> : (
      <div className="grid items-start gap-4 xl:grid-cols-[17rem_minmax(0,1fr)]">
        <nav aria-label="Contacts" className={panel}>
          <h2 className="mb-3 font-semibold">{actor.role === "teacher" ? "Students and markers" : "Teachers"}</h2>
          {contacts.length ? <ul className="max-h-[29rem] divide-y divide-border overflow-auto">
            {contacts.map((item) => <li key={`${item.batchId}:${item.contactId}`}>
              <Link href={`/messages?batch=${item.batchId}&contact=${item.contactId}`}
                aria-current={selected === item ? "page" : undefined}
                className={`block rounded-lg px-2 py-3 text-sm hover:bg-muted ${selected === item ? "bg-muted" : ""}`}>
                <span className="block break-all font-medium">{item.contact}</span>
                <span className="text-muted-foreground">{item.batch} · {item.role}</span>
              </Link>
            </li>)}
          </ul> : <EmptyState>No contacts are available in your assigned batches.</EmptyState>}
        </nav>
        <section className={panel}>
          {selected ? <>
            <h2 className="break-all text-lg font-semibold">{selected.contact}</h2>
            <p className="mb-4 text-sm text-muted-foreground">{selected.batch}</p>
            {response?.error || !messages.success ? <p role="alert">This conversation is unavailable.</p> : <>
              <ConversationRefresh />
              {messages.data.length ? <ol aria-label="Recent messages" className="mb-5 grid max-h-[28rem] gap-3 overflow-auto pr-1">
                {messages.data.map((message) => <li key={message.id}
                  className={`w-fit min-w-0 max-w-[90%] rounded-xl px-4 py-3 ${message.mine ? "justify-self-end bg-primary text-primary-foreground" : "bg-muted"}`}>
                  <p className="whitespace-pre-wrap wrap-anywhere text-sm">{message.body}</p>
                  <time dateTime={message.createdAt} className={`mt-1 block text-xs ${message.mine ? "text-neutral-300" : "text-muted-foreground"}`}>{time.format(new Date(message.createdAt))}</time>
                </li>)}
              </ol> : <EmptyState>No messages yet.</EmptyState>}
              <MessageComposer key={`${selected.batchId}:${selected.contactId}`} id={randomUUID()} batch={selected.batchId} contact={selected.contactId} />
            </>}
          </> : <p className="text-sm text-muted-foreground">Choose a contact to open a private conversation.</p>}
        </section>
      </div>
    )}
  </section>;
}
