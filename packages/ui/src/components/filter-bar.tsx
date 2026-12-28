import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "../lib/utils";

export function FilterBar({
  children, className, submitLabel = "Apply filters", pending, reset, ...form
}: ComponentPropsWithoutRef<"form"> & {
  submitLabel?: string;
  pending?: boolean;
  reset?: ReactNode;
}) {
  return <form {...form} className={cn("filter-bar", className)}>
    {children}
    <div className="filter-bar-actions">
      <button type="submit" className="filter-bar-submit" disabled={pending}>{submitLabel}</button>
      {reset}
    </div>
  </form>;
}

export function FilterSelect({
  label, children, ...select
}: Omit<ComponentPropsWithoutRef<"select">, "className"> & { label: string }) {
  return <label className="filter-field">
    <span>{label}</span>
    <select key={String(select.defaultValue ?? "")} {...select} className="filter-control">{children}</select>
  </label>;
}

export function FilterInput({
  label, ...input
}: Omit<ComponentPropsWithoutRef<"input">, "className"> & { label: string }) {
  return <label className="filter-field">
    <span>{label}</span>
    <input key={String(input.defaultValue ?? "")} {...input} className="filter-control" />
  </label>;
}

export function FilterSearch({
  label, name = "q", ...input
}: Omit<ComponentPropsWithoutRef<"input">, "className" | "type"> & { label: string }) {
  return <label className="filter-field filter-search">
    <span>{label}</span>
    <span className="filter-search-control">
      <span className="filter-search-icon" aria-hidden="true" />
      <input key={String(input.defaultValue ?? "")} {...input} name={name} type="search" className="filter-control" />
    </span>
  </label>;
}

export function FilterTabs({ children, className, ...nav }: ComponentPropsWithoutRef<"nav">) {
  return <nav {...nav} className={cn("filter-tabs", className)}>{children}</nav>;
}
