"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useElyraAuth } from "@/components/providers/PrivyClientProvider";
import { accountKey } from "@/lib/account";
import type { ExitScan, RoundTripEstimate, SavedCheck, SealedExitCheck } from "@/lib/exitWatch/types";
import { useAuthedFetch } from "@/lib/useAuthedFetch";

/* ---------------------------------------------------------------------------
   Running an exit check, a wallet scan or a Size a buy estimate from the page.

   On demand, never polled: each run spends live Jupiter quotes, so it starts
   only when the person asks. A result belongs to the account and the
   selection it was run for — it is shown only while both still match, and a
   run that finishes after either changed is dropped, so one account's
   holdings never appear under the next (lib/account.ts).
--------------------------------------------------------------------------- */

export interface RunFailure {
  /** The route's code ("rate_limited", "not_held", …), "network" when nothing came back. */
  code: string;
  status: number;
}

export interface RunState<T> {
  status: "idle" | "running" | "done" | "failed";
  data: T | null;
  failure: RunFailure | null;
  /** When the last answer arrived, for "checked … ago". */
  finishedAt: number | null;
}

interface Held<T> extends RunState<T> {
  account: string | null;
  key: string | null;
}

const IDLE: RunState<never> = { status: "idle", data: null, failure: null, finishedAt: null };

function useRun<T>(url: string, key: string | null) {
  const auth = useElyraAuth();
  const send = useAuthedFetch();
  const account = accountKey(auth);
  const [held, setHeld] = useState<Held<T>>({ ...IDLE, account, key });
  const generation = useRef(0);
  const current = useRef({ account, key });
  useEffect(() => {
    current.current = { account, key };
  }, [account, key]);

  const run = useCallback(
    async (body: object) => {
      generation.current += 1;
      const started = generation.current;
      const owner = { account, key };
      setHeld((previous) => ({
        status: "running",
        /* A re-run of the same selection keeps the last answer on screen beneath the progress. */
        data: previous.account === account && previous.key === key ? previous.data : null,
        failure: null,
        finishedAt: previous.account === account && previous.key === key ? previous.finishedAt : null,
        account,
        key,
      }));
      const stillOurs = () => started === generation.current && current.current.account === owner.account && current.current.key === owner.key;
      try {
        const response = await send(url, { method: "POST", body: JSON.stringify(body), cache: "no-store" });
        const json = (await response.json().catch(() => null)) as (T & { code?: unknown }) | null;
        if (!stillOurs()) return;
        if (!response.ok || json === null) {
          const code = json !== null && typeof json.code === "string" ? json.code : "upstream";
          setHeld({ status: "failed", data: null, failure: { code, status: response.status }, finishedAt: Date.now(), ...owner });
          return;
        }
        setHeld({ status: "done", data: json, failure: null, finishedAt: Date.now(), ...owner });
      } catch {
        if (!stillOurs()) return;
        setHeld({ status: "failed", data: null, failure: { code: "network", status: 0 }, finishedAt: Date.now(), ...owner });
      }
    },
    [send, url, account, key],
  );

  const state: RunState<T> = held.account === account && held.key === key ? held : IDLE;
  return { state, run };
}

/** One exit check, for the selection `key` names. A signed-in caller's answer carries its seal, for saving. */
export function useExitCheck(key: string | null) {
  return useRun<SealedExitCheck>("/api/exit-watch/check", key);
}

/** The signed-in wallet's scan. */
export function useExitScan() {
  return useRun<ExitScan>("/api/exit-watch/scan", "scan");
}

/** Size a buy: one result at a time, kept while the form changes so it can be compared with what is typed next. */
export function useSizeBuy() {
  return useRun<RoundTripEstimate>("/api/exit-watch/size", "size");
}

/* ---------------------------------------------------------------------------
   Exit Watch history: one position's saved checks, and saving one.

   Read when the history is opened and again after a save or a delete —
   never polled. Like a run, a read belongs to the account that made it: a
   read that finishes after the account changed is dropped, and the list is
   shown only while its account is still the one signed in.
--------------------------------------------------------------------------- */

export interface HistoryState {
  status: "idle" | "loading" | "ready" | "failed" | "unconfigured";
  checks: SavedCheck[];
  /** Saved checks left out because their stored contents no longer match their seal. */
  unverified: number;
  failure: RunFailure | null;
}

const NO_HISTORY: HistoryState = { status: "idle", checks: [], unverified: 0, failure: null };

/** One position's saved checks (same mint, into USDC), newest first. Reads only while `enabled`. */
export function useSavedChecks(mint: string | null, enabled: boolean) {
  const auth = useElyraAuth();
  const send = useAuthedFetch();
  const account = accountKey(auth);
  const [held, setHeld] = useState<HistoryState & { account: string | null; mint: string | null }>({ ...NO_HISTORY, account, mint });
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    if (mint === null || account === null) return;
    generation.current += 1;
    const started = generation.current;
    setHeld((previous) => ({ ...(previous.account === account && previous.mint === mint ? previous : NO_HISTORY), status: "loading", failure: null, account, mint }));
    try {
      const response = await send(`/api/exit-watch/snapshots?mint=${encodeURIComponent(mint)}`, { cache: "no-store" });
      const json = (await response.json().catch(() => null)) as { checks?: SavedCheck[]; unverified?: number; code?: string; unconfigured?: boolean } | null;
      if (started !== generation.current) return;
      if (!response.ok || json === null || !Array.isArray(json.checks)) {
        const code = typeof json?.code === "string" ? json.code : "upstream";
        setHeld({ ...NO_HISTORY, status: json?.unconfigured === true ? "unconfigured" : "failed", failure: { code, status: response.status }, account, mint });
        return;
      }
      setHeld({ status: "ready", checks: json.checks, unverified: json.unverified ?? 0, failure: null, account, mint });
    } catch {
      if (started !== generation.current) return;
      setHeld({ ...NO_HISTORY, status: "failed", failure: { code: "network", status: 0 }, account, mint });
    }
  }, [send, mint, account]);

  useEffect(() => {
    if (!enabled || mint === null || account === null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a read on open: the request is the external system this syncs with
    void refresh();
  }, [enabled, mint, account, refresh]);

  /** Deletes one saved check, then reads the list again. */
  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const response = await send(`/api/exit-watch/snapshots/${encodeURIComponent(id)}`, { method: "DELETE", cache: "no-store" });
        await refresh();
        return response.ok;
      } catch {
        return false;
      }
    },
    [send, refresh],
  );

  const state: HistoryState = held.account === account && held.mint === mint && account !== null ? held : NO_HISTORY;
  return { state, refresh, remove };
}

export interface SaveState {
  status: "idle" | "saving" | "saved" | "existing" | "failed";
  failure: RunFailure | null;
  /** The saved check's id, once saved. */
  id: string | null;
}

const NOT_SAVED: SaveState = { status: "idle", failure: null, id: null };

/** Saving the check on screen to the account's history. One state per check, so a new run starts unsaved. */
export function useSaveCheck(check: SealedExitCheck | null) {
  const auth = useElyraAuth();
  const send = useAuthedFetch();
  const account = accountKey(auth);
  const marker = check === null ? null : `${check.position.mint}:${check.checkedAt}`;
  const [held, setHeld] = useState<SaveState & { account: string | null; marker: string | null }>({ ...NOT_SAVED, account, marker });

  const save = useCallback(async (): Promise<SaveState> => {
    if (check === null || typeof check.seal !== "string") return NOT_SAVED;
    const owner = { account, marker };
    setHeld({ status: "saving", failure: null, id: null, ...owner });
    try {
      const { seal, ...result } = check;
      const response = await send("/api/exit-watch/snapshots", { method: "POST", body: JSON.stringify({ check: result, seal }), cache: "no-store" });
      const json = (await response.json().catch(() => null)) as { created?: boolean; saved?: { id: string }; code?: string } | null;
      const next: SaveState =
        response.ok && json?.saved !== undefined
          ? { status: json.created === false ? "existing" : "saved", failure: null, id: json.saved.id }
          : { status: "failed", failure: { code: typeof json?.code === "string" ? json.code : "upstream", status: response.status }, id: null };
      setHeld({ ...next, ...owner });
      return next;
    } catch {
      const next: SaveState = { status: "failed", failure: { code: "network", status: 0 }, id: null };
      setHeld({ ...next, ...owner });
      return next;
    }
  }, [send, check, account, marker]);

  const state: SaveState = held.account === account && held.marker === marker ? held : NOT_SAVED;
  return { state, save };
}
