"use client";

import { Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useCopy } from "@/lib/clipboard";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/* The Arena's small parts, shared by every tab: fields, cards, a problem line, a copy button. */

/* 16px on a touch screen comes from the app's own rule for fields (app/globals.css).
   Inputs take --border-strong (brand doc 1.3); focus is the global
   :focus-visible ring, which a utility cannot override — a ring here as
   well would draw two. */
export const field = cn(
  "type-data h-[var(--control-h)] w-full min-w-0 rounded-control border border-border-strong bg-surface-base px-3",
  "text-text-primary placeholder:text-text-muted",
);

export function Label({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="type-label text-text-secondary">
      {children}
    </label>
  );
}

export function Problem({ text }: { text: string | null }) {
  if (text === null) return null;
  return (
    <p role="alert" className="type-label rounded-card border border-negative/40 bg-negative-bg px-3 py-2 text-negative">
      {text}
    </p>
  );
}

export function Done({ text }: { text: string | null }) {
  if (text === null) return null;
  return (
    <p role="status" className="type-label text-positive">
      {text}
    </p>
  );
}

export function Card({ title, right, children, className }: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col gap-3 rounded-panel border border-border-subtle bg-surface-raised p-4", className)}>
      <header className="flex items-center justify-between gap-2">
        <h2 className="type-h2 min-w-0 text-text-primary">{title}</h2>
        {right}
      </header>
      {children}
    </section>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useT();
  const { state, copy } = useCopy();
  return (
    <Button size="xs" variant="quiet" onClick={() => void copy(text)} aria-label={label}>
      <Copy size={12} aria-hidden />
      {state === "copied" ? t("Copied") : t("Copy")}
    </Button>
  );
}

/** A line of text to share, with its copy button. */
export function ShareLine({ text, label }: { text: string; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-card border border-border-subtle bg-surface-base px-3 py-2">
      <span className="type-data-sm min-w-0 flex-1 text-text-primary">{text}</span>
      <CopyButton text={text} label={label} />
    </div>
  );
}

/** Figures side by side, parted by fine dividers: the puzzle's rating, streak and played count. */
export function Stats({ items }: { items: readonly (readonly [string, string])[] }) {
  return (
    <dl className="grid grid-cols-3 divide-x divide-border-subtle border-y border-border-subtle py-3">
      {items.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col gap-0.5 px-3 first:pl-0">
          <dt className="type-label truncate text-text-secondary">{label}</dt>
          <dd className="type-h2 truncate tabular-nums text-text-primary">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A compact line of the Today page: an eyebrow, what is in play, and the
 * button that opens its tab. The button sits beside the words, or under
 * them once the column is too narrow for both.
 */
export function Row({ eyebrow, children, action }: { eyebrow: string; children: React.ReactNode; action: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3 border-b border-border-subtle py-3.5 @max-[22rem]:flex-col @max-[22rem]:items-stretch">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="type-eyebrow text-text-muted">{eyebrow}</span>
        {children}
      </div>
      <div className="shrink-0 @max-[22rem]:self-start">{action}</div>
    </div>
  );
}

/** A tab's heading, with whatever sits at its right. */
export function TabTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3">
      <h2 className="type-h1 min-w-0 text-text-primary">{title}</h2>
      {right}
    </div>
  );
}

export const rating = (value: number) => Math.round(value).toLocaleString("en-US");

/** The tone of a percentage: gain, loss, or nothing yet. */
export const pctTone = (value: number | null) => (value === null ? "text-text-muted" : Math.round(value * 100) > 0 ? "text-positive" : Math.round(value * 100) < 0 ? "text-negative" : "text-text-secondary");
