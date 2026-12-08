"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useElyraAuth } from "@/components/providers/PrivyClientProvider";
import { DemoPresets } from "@/components/exitWatch/DemoPresets";
import { ExitCheckPanel, type PositionPreview } from "@/components/exitWatch/ExitCheckPanel";
import { FailureCard } from "@/components/exitWatch/parts";
import { SalesReceipts } from "@/components/exitWatch/Receipt";
import { SizeBuy } from "@/components/exitWatch/SizeBuy";
import { WalletScan } from "@/components/exitWatch/WalletScan";
import { DEFAULT_TOLERANCE_BPS } from "@/lib/exitWatch/engine";
import { EXIT_SAMPLES, sampleById } from "@/lib/exitWatch/samples";
import { buyDraftFrom, exitWatchHref, initialBuyDraft, selectionFrom, selectionKey, selectionOf, WSOL_MINT, type BuyDraft, type Selection } from "@/lib/exitWatch/present";
import type { ExitPosition, ExitScan } from "@/lib/exitWatch/types";
import { useExitScan, useSizeBuy } from "@/lib/exitWatch/useExitWatch";
import { useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Exit Watch: what it would cost to leave a Solana position now.

   A list, then one position. The list is the wallet scan (signed in) or the
   demo's two samples (anyone); choosing a row opens its full exit check in
   place, with a way back. Everything is in the address — `?sample=wif` or
   `?mint=<mint>` ("SOL" for native SOL) names the position, `?tab=` the
   list — so a Portfolio row or a shared link opens the same check. `run=1`
   runs it on arrival; only an explicit click adds it, and it is dropped from
   the address once the run starts, so a reload never spends quotes by
   itself.

   The third tab, Size a buy, prices a round trip into a token and back at
   a few USDC sizes (components/exitWatch/SizeBuy.tsx). The fourth,
   Receipts, lists the sales made from Exit Watch with their on-chain
   execution receipts (components/exitWatch/Receipt.tsx). `?buySample=` or
   `?buyToken=` only fill its form; it runs when the person presses the
   button.

   The scan, the Size a buy form and its result live here rather than in
   their tabs, so opening a row and coming back keeps them on screen.
--------------------------------------------------------------------------- */

const TABS = [
  ["wallet", msg("Your wallet")],
  ["demo", msg("Demo")],
  ["buy", msg("Size a buy")],
  ["receipts", msg("Receipts")],
] as const;
type Tab = (typeof TABS)[number][0];

/** The header's position before a check returns: the sample, the scanned holding, or as little as the address says. */
function previewFor(selection: Selection, scan: ExitScan | null): PositionPreview | null {
  if (selection.kind === "sample") {
    const sample = sampleById(selection.id);
    if (sample === null) return null;
    return { kind: "sample", mint: sample.mint, native: false, symbol: sample.symbol, name: sample.name, verified: true, amountDecimal: sample.quantity, illustrative: true };
  }
  const key = selectionKey(selection);
  const scanned = [...(scan?.rows.map((row) => row.position) ?? []), ...(scan?.others.map((other) => other.position) ?? [])].find(
    (position) => selectionKey(selectionOf(position)) === key,
  );
  if (scanned !== undefined) return scanned;
  if (selection.mint === "SOL") return { kind: "holding", mint: WSOL_MINT, native: true, symbol: "SOL", name: "Solana", verified: true };
  /* Not known yet: named by its address alone until the check says whether it is verified — never labelled either way before then. */
  return { kind: "holding", mint: selection.mint, native: false, symbol: null, name: null, verified: true };
}

export function ExitWatchView() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const auth = useElyraAuth();
  const scan = useExitScan();
  const sizeBuy = useSizeBuy();
  const [draft, setDraft] = useState<BuyDraft>(() => initialBuyDraft(EXIT_SAMPLES[0]?.id ?? "wif", DEFAULT_TOLERANCE_BPS));
  const [ran, setRan] = useState<string | null>(null);
  const selection = selectionFrom(params);
  const autoRun = params.get("run") === "1";
  const raw = params.get("tab");
  const tab: Tab = raw === "wallet" || raw === "demo" || raw === "buy" || raw === "receipts" ? raw : auth.authenticated ? "wallet" : "demo";

  /* An arrival link fills the form once per link — adjusted during render, so the form never shows a frame of the old one. */
  const seed = tab === "buy" ? `${params.get("buySample") ?? ""}|${params.get("buyToken") ?? ""}` : "|";
  const [seeded, setSeeded] = useState("|");
  if (seed !== seeded) {
    setSeeded(seed);
    const filled = buyDraftFrom(params, draft);
    if (filled !== null) setDraft(filled);
  }

  const listHref = (next: Tab) => `/exit-watch?tab=${next}`;
  const selectTab = (next: Tab) => router.replace(listHref(next), { scroll: false });
  const open = (next: Selection, run: boolean) => router.push(exitWatchHref(next, { run }), { scroll: false });
  const openPosition = (position: ExitPosition) => open(selectionOf(position), true);

  if (selection !== null) {
    const preview = previewFor(selection, scan.state.data);
    const back = selection.kind === "sample" ? "demo" : "wallet";
    const backLabel = selection.kind === "sample" ? t("All samples") : scan.state.data !== null ? t("Back to the wallet scan") : t("Your wallet");
    if (preview === null) {
      return (
        <div className="flex flex-col gap-4">
          <FailureCard failure={{ code: "unknown_sample", status: 404 }} />
          <DemoPresets onPick={(sample) => open({ kind: "sample", id: sample.id }, false)} />
        </div>
      );
    }
    return (
      <ExitCheckPanel
        key={selectionKey(selection)}
        selection={selection}
        preview={preview}
        autoRun={autoRun}
        onAutoRunDone={() => router.replace(exitWatchHref(selection), { scroll: false })}
        onBack={() => router.push(listHref(back), { scroll: false })}
        backLabel={backLabel}
      />
    );
  }

  /* Arrow keys move along the strip and select, as a tab list does. */
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const at = TABS.findIndex(([id]) => id === tab);
    const to = event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : (at + (event.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length;
    selectTab(TABS[to][0]);
    event.currentTarget.querySelector<HTMLElement>(`#exit-tab-${TABS[to][0]}`)?.focus();
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p className="type-body-sm text-text-secondary">
        {t("What would it cost to leave? Exit Watch asks Jupiter what it would pay in USDC at every size and holds each quote to CoinGecko's price.")}
      </p>
      <div role="tablist" aria-label={t("Exit Watch")} onKeyDown={onKeyDown} className="grid grid-cols-4 gap-1 rounded-control border border-border-subtle bg-surface-base p-1">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            id={`exit-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls="exit-panel"
            tabIndex={tab === id ? 0 : -1}
            onClick={() => selectTab(id)}
            className={cn(
              "type-label flex min-h-10 items-center justify-center rounded-chip px-2 text-center",
              "transition-colors duration-[var(--dur-fast)] ease-brand",
              tab === id ? "bg-surface-active font-semibold text-text-primary" : "text-text-muted hover:bg-surface-hover hover:text-text-primary",
            )}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <div id="exit-panel" role="tabpanel" aria-labelledby={`exit-tab-${tab}`} className="flex min-w-0 flex-col gap-3">
        {tab === "wallet" ? (
          <WalletScan state={scan.state} onScan={() => void scan.run({})} onOpen={openPosition} />
        ) : tab === "demo" ? (
          <DemoPresets onPick={(sample) => open({ kind: "sample", id: sample.id }, false)} />
        ) : tab === "receipts" ? (
          <SalesReceipts />
        ) : (
          <SizeBuy
            draft={draft}
            onDraft={setDraft}
            state={sizeBuy.state}
            ran={ran}
            onRun={(body, quoted) => {
              setRan(quoted);
              void sizeBuy.run(body);
            }}
          />
        )}
      </div>
    </div>
  );
}

