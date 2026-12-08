/* ---------------------------------------------------------------------------
   One public sample result, shared.

   The public samples (lib/exitWatch/samples.ts) are the same position for
   every visitor, so their exit check and Size a buy estimate are the same
   answer for everyone at a given moment. Each run spends five or six
   Jupiter quotes, and Jupiter's limit is per organisation over a sliding
   minute (Free: 60 requests) — shared with every other part of Elyra that
   quotes, prices or looks up a token. Re-quoting the same sample for each
   visitor would spend that budget on identical answers and turn a second
   judge's click into "rate limit reached".

   So a sample's result is kept for a short time and handed to everyone who
   asks for the same sample and tolerance; a visitor who arrives while it is
   being worked out waits for that same run rather than starting another.
   The result is never altered: it carries its own checkedAt and quote times,
   which the page shows, so a shared answer reads as exactly as old as it is.
   A complete result is kept longer than a partial one, so a degraded answer
   is retried soon without every visitor retrying it at once. A run that
   throws is forgotten at once.

   Only samples come through here. A holding is one wallet's own balance and
   is always checked fresh, for that wallet.
--------------------------------------------------------------------------- */

interface Entry {
  promise: Promise<unknown>;
  /** When the run finished; null while it is still running. */
  settledAt: number | null;
  /** How long a finished result is handed out. */
  keepMs: number;
}

/** Samples times tolerances in use: small, but tolerance is the caller's, so the map is pruned past this. */
const MAX_ENTRIES = 64;

const entries = new Map<string, Entry>();

function live(entry: Entry, now: number): boolean {
  return entry.settledAt === null || now - entry.settledAt < entry.keepMs;
}

/**
 * The result for `key`: a live one if there is one, else `run()`, shared
 * with every caller of the same key until `keepFor(result)` milliseconds
 * after it finishes.
 */
export function shareResult<T>(key: string, run: () => Promise<T>, keepFor: (result: T) => number, now: () => number = Date.now): Promise<T> {
  const existing = entries.get(key);
  if (existing !== undefined && live(existing, now())) return existing.promise as Promise<T>;

  if (entries.size >= MAX_ENTRIES) {
    for (const [stale, entry] of entries) if (!live(entry, now())) entries.delete(stale);
    /* Still full: the oldest goes. Map keeps insertion order. */
    while (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
  }

  const entry: Entry = { promise: Promise.resolve(), settledAt: null, keepMs: 0 };
  entry.promise = run().then(
    (result) => {
      entry.settledAt = now();
      entry.keepMs = Math.max(0, keepFor(result));
      return result;
    },
    (error: unknown) => {
      if (entries.get(key) === entry) entries.delete(key);
      throw error;
    },
  );
  entries.set(key, entry);
  return entry.promise as Promise<T>;
}

/** A complete sample answer is handed out for a minute; a partial or failed one for 15 seconds. */
export const SHARE_COMPLETE_MS = 60_000;
export const SHARE_DEGRADED_MS = 15_000;

export function keepSample(result: { status: string }): number {
  return result.status === "complete" ? SHARE_COMPLETE_MS : SHARE_DEGRADED_MS;
}

/** Test seam. */
export function clearShared(): void {
  entries.clear();
}
