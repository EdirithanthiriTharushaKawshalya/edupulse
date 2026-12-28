"use client";

import { useActionState } from "react";
import { Button } from "@edupulse/ui";

type State = { message: string; success?: boolean; devices?: { id: string; lastActivity: string }[] };
type Field = { name: string; label: string; type: string; autocomplete: string; maxLength?: number };

export function AuthForm({ submit, fields, label }: {
  submit: (state: State, form: FormData) => Promise<State>;
  fields: readonly Field[];
  label: string;
}) {
  const [state, action, pending] = useActionState(submit, { message: "" });
  return (
    <form action={action} className="grid gap-4">
      {fields.map((field) => (
        <label key={field.name} className="grid gap-1.5 text-sm font-medium">
          {field.label}
          {field.type === "textarea" ? <textarea name={field.name} rows={4} maxLength={field.maxLength} required
            className="w-full rounded-lg border border-border bg-card p-3 focus-visible:outline-2 focus-visible:outline-ring" />
            : <input name={field.name} type={field.type} autoComplete={field.autocomplete} required
            inputMode={field.name === "code" ? "numeric" : undefined}
            maxLength={field.name === "code" ? 6 : field.type === "email" ? 254 : 128}
            className="min-h-11 w-full rounded-lg border border-border bg-card px-3 focus-visible:outline-2 focus-visible:outline-ring" />}
        </label>
      ))}
      {state.devices?.length ? <label className="grid gap-1.5 text-sm font-medium">
        End a session to continue
        <select name="replaceSession" required className="min-h-11 rounded-lg border border-border bg-card px-3" defaultValue="">
          <option value="" disabled>Select a device session</option>
          {state.devices.map((device) => <option key={device.id} value={device.id}>
            Last active {new Date(device.lastActivity).toLocaleString()}
          </option>)}
        </select>
      </label> : null}
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Please wait..." : label}</Button>
      {state.message && <p role="status" className={state.success ? "text-sm text-primary" : "text-sm text-destructive"}>{state.message}</p>}
    </form>
  );
}
