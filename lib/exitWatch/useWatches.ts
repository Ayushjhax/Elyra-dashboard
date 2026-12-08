"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useElyraAuth } from "@/components/providers/PrivyClientProvider";
import { accountKey } from "@/lib/account";
import { refreshWatchNotices } from "@/lib/exitWatch/useWatchNotices";
import type { WatchNotice, WatchPatch, WatchRule } from "@/lib/exitWatch/watch";
import { useAuthedFetch } from "@/lib/useAuthedFetch";

/* ---------------------------------------------------------------------------
   One position's watched sizes on the Exit Watch page, through
   /api/exit-watch/alerts. Held for the account and the position it was read
   for, so a sign-out or a different position never shows another's rules,
   and a read that started before either changed is dropped.
--------------------------------------------------------------------------- */

/** Where a crossing reaches the person, as the server decides it (`channelsFor`). */
export interface WatchDelivery {
  bell: boolean;
  inbox: boolean;
  telegram: boolean;
  push: boolean;
  exitWatchAlerts: boolean;
  telegramLinked: boolean;
}

export interface WatchesState {
  status: "idle" | "loading" | "ready" | "unconfigured" | "failed";
  rules: WatchRule[];
  notices: WatchNotice[];
  delivery: WatchDelivery | null;
  intervalMinutes: number | null;
}

const NONE: WatchesState = { status: "idle", rules: [], notices: [], delivery: null, intervalMinutes: null };

/** A change's answer: null on success, else the server's words and code. */
export type WatchResult = { error: string; code: string; rule?: WatchRule | null } | null;

/** `mint` is how the page names the position: a mint, or "SOL". */
export function useWatches(mint: string | null, enabled: boolean) {
  const auth = useElyraAuth();
  const send = useAuthedFetch();
  const account = accountKey(auth);
  const [held, setHeld] = useState<WatchesState & { account: string | null; mint: string | null }>({ ...NONE, account, mint });
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    if (mint === null || account === null) return;
    generation.current += 1;
    const started = generation.current;
    setHeld((previous) => ({ ...(previous.account === account && previous.mint === mint ? previous : NONE), status: previous.status === "ready" ? "ready" : "loading", account, mint }));
    try {
      const response = await send(`/api/exit-watch/alerts?mint=${encodeURIComponent(mint)}`, { cache: "no-store" });
      const json = (await response.json().catch(() => null)) as
        | { rules?: WatchRule[]; notices?: WatchNotice[]; delivery?: WatchDelivery; limits?: { intervalMinutes: number }; unconfigured?: boolean }
        | null;
      if (started !== generation.current) return;
      if (!response.ok || json === null || !Array.isArray(json.rules)) {
        setHeld({ ...NONE, status: json?.unconfigured === true ? "unconfigured" : "failed", account, mint });
        return;
      }
      setHeld({ status: "ready", rules: json.rules, notices: json.notices ?? [], delivery: json.delivery ?? null, intervalMinutes: json.limits?.intervalMinutes ?? null, account, mint });
    } catch {
      if (started === generation.current) setHeld({ ...NONE, status: "failed", account, mint });
    }
  }, [send, mint, account]);

  useEffect(() => {
    if (!enabled || mint === null || account === null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a read on open: the request is the external system this syncs with
    void refresh();
  }, [enabled, mint, account, refresh]);

  /** Sends one change, then reads the rules and the bell's notices again. */
  const request = useCallback(
    async (url: string, init: RequestInit): Promise<WatchResult> => {
      try {
        const response = await send(url, { ...init, cache: "no-store" });
        const json = (await response.json().catch(() => null)) as { error?: string; code?: string; rule?: WatchRule | null } | null;
        await refresh();
        void refreshWatchNotices();
        if (response.ok) return null;
        return { error: json?.error ?? "That could not be saved.", code: json?.code ?? "upstream", rule: json?.rule };
      } catch {
        return { error: "The network did not answer.", code: "network" };
      }
    },
    [send, refresh],
  );

  const create = useCallback(
    (amount: string, maxShortfallBps: number) => request("/api/exit-watch/alerts", { method: "POST", body: JSON.stringify({ mint, amount, maxShortfallBps }) }),
    [request, mint],
  );
  const update = useCallback((id: string, patch: WatchPatch) => request(`/api/exit-watch/alerts/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) }), [request]);
  const remove = useCallback((id: string) => request(`/api/exit-watch/alerts/${encodeURIComponent(id)}`, { method: "DELETE" }), [request]);
  /** Turns on Telegram and push for Exit Watch alerts: the person's notification setting, the same one Connections shows. */
  const enableChannels = useCallback(
    () => request("/api/telegram/notifications", { method: "PATCH", body: JSON.stringify({ exitWatchAlerts: true }) }),
    [request],
  );

  const state: WatchesState = held.account === account && held.mint === mint && account !== null ? held : NONE;
  return { state, refresh, create, update, remove, enableChannels };
}
