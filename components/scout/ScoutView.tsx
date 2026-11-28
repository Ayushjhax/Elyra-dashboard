"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { AutoBuysTab } from "@/components/scout/AutoBuysTab";
import { PolyBasketsTab } from "@/components/scout/PolyBasketsTab";
import { PolyScanTab } from "@/components/scout/PolyScanTab";
import { ReadTab } from "@/components/scout/ReadTab";
import { SmartMoneyTab } from "@/components/scout/SmartMoneyTab";
import { useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Scout: read any video, post or article with every claim graded; see what
   smart money just did; let it trigger auto-buys; scan Polymarket and hold
   its outcomes in paper baskets. Free to run: public data and Gemini's free
   tier. The tab is in the address (`?tab=`), so a notice can open one.
--------------------------------------------------------------------------- */

const TABS = [
  ["read", msg("Read")],
  ["smart", msg("Smart money")],
  ["autobuys", msg("Auto-buys")],
  ["polyscan", msg("Poly scan")],
  ["baskets", msg("Poly baskets")],
] as const;
type Tab = (typeof TABS)[number][0];

export function ScoutView() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("tab");
  const tab: Tab = TABS.find(([id]) => id === raw)?.[0] ?? "read";
  const select = (next: Tab) => {
    const query = new URLSearchParams(params.toString());
    query.set("tab", next);
    router.replace(`/scout?${query}`, { scroll: false });
  };
  /* Arrow keys move along the strip and select, as a tab list does; Home and End jump to either end. */
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const at = TABS.findIndex(([id]) => id === tab);
    const to =
      event.key === "ArrowRight" ? (at + 1) % TABS.length
        : event.key === "ArrowLeft" ? (at - 1 + TABS.length) % TABS.length
          : event.key === "Home" ? 0
            : event.key === "End" ? TABS.length - 1
              : null;
    if (to === null) return;
    event.preventDefault();
    select(TABS[to][0]);
    event.currentTarget.querySelector<HTMLElement>(`#scout-tab-${TABS[to][0]}`)?.focus();
  };

  return (
    <>
      {/* Five equal columns; a long label wraps inside its own tab, so the strip never leaves one tab on a row of its own.
          One selected treatment for every tab — a raised tile, never the lime of a primary action. */}
      <div
        role="tablist"
        aria-label={t("Scout")}
        onKeyDown={onKeyDown}
        className="grid grid-cols-5 gap-1 rounded-control border border-border-subtle bg-surface-base p-1"
      >
        {TABS.map(([id, label]) => (
          <button
            key={id}
            id={`scout-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls="scout-panel"
            tabIndex={tab === id ? 0 : -1}
            onClick={() => select(id)}
            className={cn(
              "type-label flex min-h-10 items-center justify-center text-balance rounded-chip px-1 py-1 text-center leading-tight",
              "transition-colors duration-[var(--dur-fast)] ease-brand",
              tab === id ? "bg-surface-active font-semibold text-text-primary" : "text-text-muted hover:bg-surface-hover hover:text-text-primary",
            )}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <div id="scout-panel" role="tabpanel" aria-labelledby={`scout-tab-${tab}`} className="flex min-w-0 flex-col gap-3">
        {tab === "read" && <ReadTab />}
        {tab === "smart" && <SmartMoneyTab />}
        {tab === "autobuys" && <AutoBuysTab />}
        {tab === "polyscan" && <PolyScanTab onOpenBaskets={() => select("baskets")} />}
        {tab === "baskets" && <PolyBasketsTab onOpenScan={() => select("polyscan")} />}
      </div>
    </>
  );
}
