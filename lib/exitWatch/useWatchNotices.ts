"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useElyraAuth } from "@/components/providers/PrivyClientProvider";
import { accountKey } from "@/lib/account";
import type { NotificationItem } from "@/lib/activity/notifications";
import { formatBps } from "@/lib/exitWatch/present";
import { watchAmount, watchLabel, type WatchNotice } from "@/lib/exitWatch/watch";
import { useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/translate";
import { useAuthedFetch } from "@/lib/useAuthedFetch";

/* ---------------------------------------------------------------------------
   Exit Watch's crossings, for the website's bell, as one reference-counted
   store over /api/exit-watch/notices.

   Read once when the person signs in, then every two minutes only while
   they have an active rule — and not while the page is hidden. The
   scheduler writes a notice at most every five minutes, so nothing is
   missed. It resets when `accountKey` changes and drops a read that started
   under the previous account, so one person's notices never show under the
   next. `refresh()` is called by the page after the person changes a rule.
--------------------------------------------------------------------------- */

interface StoreState {
  notices: WatchNotice[];
  /** How many rules are on. */
  active: number;
  loaded: boolean;
}

const POLL_MS = 120_000;
const INITIAL: StoreState = { notices: [], active: 0, loaded: false };

let state: StoreState = INITIAL;
const listeners = new Set<() => void>();
let inFlight: Promise<void> | null = null;
let generation = 0;
let owner: string | null | undefined;
let fetcher: ((url: string, init?: RequestInit) => Promise<Response>) | null = null;
let pollers = 0;
let timer: ReturnType<typeof setInterval> | null = null;

function emit(next: Partial<StoreState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function read(): Promise<void> {
  if (inFlight !== null) return inFlight;
  if (fetcher === null) return Promise.resolve();
  const started = generation;
  const send = fetcher;
  inFlight = (async () => {
    try {
      const response = await send("/api/exit-watch/notices", { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as { notices?: WatchNotice[]; active?: number };
      if (started !== generation) return;
      emit({ notices: body.notices ?? [], active: body.active ?? 0, loaded: true });
    } catch {
      /* The bell keeps what it last showed; the next poll tries again. */
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

function reset(): void {
  generation += 1;
  inFlight = null;
  state = INITIAL;
  for (const listener of listeners) listener();
}

function startPolling(): () => void {
  pollers += 1;
  if (timer === null) {
    timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void read();
    }, POLL_MS);
  }
  return () => {
    pollers -= 1;
    if (pollers === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Read the notices again now: after the person makes, pauses or removes a rule. */
export function refreshWatchNotices(): Promise<void> {
  return read();
}

export function useWatchNotices(): StoreState & { signedIn: boolean } {
  const auth = useElyraAuth();
  const authedFetch = useAuthedFetch();
  const store = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => INITIAL,
  );
  const signedIn = auth.ready && auth.authenticated;
  const account = signedIn ? accountKey(auth) : null;

  useEffect(() => {
    fetcher = authedFetch;
  }, [authedFetch]);

  useEffect(() => {
    if (!auth.ready) return;
    if (owner !== undefined && owner !== account) reset();
    owner = account;
    if (account !== null && !state.loaded) void read();
  }, [auth.ready, account]);

  const polling = signedIn && store.active > 0;
  useEffect(() => {
    if (!polling) return;
    return startPolling();
  }, [polling]);

  return useMemo(() => ({ ...store, signedIn }), [store, signedIn]);
}

/** A crossing as the bell shows it, in the reader's language; it opens the position it is about. */
export function useExitWatchNotifications(): NotificationItem[] {
  const t = useT();
  const { notices, signedIn } = useWatchNotices();
  return useMemo<NotificationItem[]>(() => {
    if (!signedIn) return [];
    return notices.map((notice) => {
      const values = { size: watchAmount(notice, notice.amount), token: watchLabel(notice), limit: formatBps(String(notice.maxShortfallBps)) };
      return {
        id: `exit-watch:${notice.id}`,
        category: "exitWatch" as const,
        title: notice.state === "no_route" ? msg("Exit Watch: no route") : msg("Exit Watch: past your limit"),
        description:
          notice.state === "no_route"
            ? t("Jupiter found no route to sell {size} {token} into USDC.", values)
            : t("Selling {size} {token} would be {shortfall} bps under CoinGecko's price. Your limit is {limit} bps.", {
                ...values,
                shortfall: notice.shortfallBps === null ? "—" : formatBps(notice.shortfallBps),
              }),
        at: notice.createdAt,
        target: { kind: "link" as const, href: notice.route, external: false },
      };
    });
  }, [signedIn, notices, t]);
}
