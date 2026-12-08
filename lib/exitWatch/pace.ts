import type { ToolResult } from "@/lib/providers/types";

/* ---------------------------------------------------------------------------
   Exit Watch's Jupiter quotes, paced.

   Jupiter limits requests per organisation, not per key, over a short
   window, and every part of Elyra that quotes, prices or looks up a token
   draws on the same allowance. The key Elyra runs on answered with
   `x-ratelimit-remaining: 9` after one request and a reset ten seconds
   later (measured 2026-12-08): ten requests per ten seconds, the Free
   plan's one a second. One exit check is five quotes and one Size a buy
   estimate six, so two clicks in quick succession used to spend the whole
   window and the third came back "rate limit reached" — and enough of
   those trip the provider's circuit breaker for everything else.

   So Exit Watch keeps to QUOTES_PER_WINDOW quotes in any WINDOW_MS, leaving
   the rest of the window to the rest of Elyra, and a quote past that waits
   for the oldest one to age out instead of being sent to fail. A quote that
   would wait longer than MAX_WAIT_MS is answered as rate-limited without
   calling Jupiter, which the page already shows as its own state. The
   count is per server process; on a paid Jupiter plan these numbers can
   rise.
--------------------------------------------------------------------------- */

export const QUOTES_PER_WINDOW = 8;
export const WINDOW_MS = 10_000;
export const MAX_WAIT_MS = 20_000;

export interface PaceOptions {
  perWindow: number;
  windowMs: number;
  maxWaitMs: number;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

/**
 * A slot keeper: `take()` resolves true once a request may go out (waiting
 * for one if the window is full), or false if that would take longer than
 * `maxWaitMs`. Callers are served in the order they asked.
 */
export function slots(options: PaceOptions): { take: () => Promise<boolean> } {
  const sent: number[] = [];
  let tail: Promise<unknown> = Promise.resolve();
  return {
    take() {
      const askedAt = options.now();
      const turn = tail.then(async () => {
        for (;;) {
          const at = options.now();
          while (sent.length > 0 && at - (sent[0] as number) >= options.windowMs) sent.shift();
          if (sent.length < options.perWindow) {
            sent.push(at);
            return true;
          }
          const freesAt = (sent[0] as number) + options.windowMs;
          if (freesAt - askedAt > options.maxWaitMs) return false;
          await options.sleep(freesAt - at);
        }
      });
      tail = turn.catch(() => undefined);
      return turn;
    },
  };
}

/** `quote`, sent only when a slot is free; past the wait, a rate-limited answer that never reached Jupiter. */
export function paced<Q, T>(quote: (request: Q) => Promise<ToolResult<T>>, keeper: { take: () => Promise<boolean> }, now: () => number = Date.now) {
  return async (request: Q): Promise<ToolResult<T>> => {
    if (await keeper.take()) return quote(request);
    return {
      ok: false,
      provider: "jupiter",
      asOf: new Date(now()).toISOString(),
      error: { code: "RATE_LIMIT", message: "Exit Watch is pacing Jupiter's quotes. Try again in a few seconds.", retryable: true },
    };
  };
}

/** The process's one keeper for Exit Watch's quotes. */
export const quoteSlots = slots({
  perWindow: QUOTES_PER_WINDOW,
  windowMs: WINDOW_MS,
  maxWaitMs: MAX_WAIT_MS,
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});
