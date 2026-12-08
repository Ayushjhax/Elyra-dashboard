import { describe, expect, it } from "vitest";
import { paced, slots } from "@/lib/exitWatch/pace";

/* Exit Watch keeps its quotes inside Jupiter's window: past the allowance a
   quote waits for a slot, in order, and one that would wait too long is
   answered as rate-limited without reaching Jupiter. A fake clock stands in
   for time. */

function clock() {
  let at = 0;
  const waits: number[] = [];
  return {
    now: () => at,
    sleep: async (ms: number) => {
      waits.push(ms);
      at += ms;
    },
    advance: (ms: number) => {
      at += ms;
    },
    waits,
  };
}

describe("slots", () => {
  it("lets the allowance through at once, then waits for the oldest to age out", async () => {
    const time = clock();
    const keeper = slots({ perWindow: 3, windowMs: 10_000, maxWaitMs: 20_000, now: time.now, sleep: time.sleep });
    const sentAt: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      expect(await keeper.take()).toBe(true);
      sentAt.push(time.now());
      time.advance(100);
    }
    /* Three at once (0, 100, 200); the fourth waits for 0 + 10 s, the fifth for 100 + 10 s. */
    expect(sentAt).toEqual([0, 100, 200, 10_000, 10_100]);
  });

  it("serves callers who ask together in the order they asked", async () => {
    const time = clock();
    const keeper = slots({ perWindow: 2, windowMs: 1_000, maxWaitMs: 5_000, now: time.now, sleep: time.sleep });
    const order: number[] = [];
    await Promise.all([0, 1, 2, 3].map(async (id) => (await keeper.take()) && order.push(id)));
    expect(order).toEqual([0, 1, 2, 3]);
  });

  it("refuses a slot that would take longer than the wait allows", async () => {
    const time = clock();
    const keeper = slots({ perWindow: 1, windowMs: 10_000, maxWaitMs: 5_000, now: time.now, sleep: time.sleep });
    expect(await keeper.take()).toBe(true);
    expect(await keeper.take()).toBe(false);
    expect(time.waits).toEqual([]);
    time.advance(10_000);
    expect(await keeper.take()).toBe(true);
  });
});

describe("paced", () => {
  it("sends a quote with a slot and answers without Jupiter when there is none", async () => {
    let sent = 0;
    const quote = async (request: { amount: string }) => {
      sent += 1;
      return { ok: true, provider: "jupiter" as const, asOf: "2026-12-08T12:00:00.000Z", data: request.amount };
    };
    const open = paced(quote, { take: async () => true });
    expect(await open({ amount: "1" })).toMatchObject({ ok: true, data: "1" });
    const shut = paced(quote, { take: async () => false }, () => Date.parse("2026-12-08T12:00:00.000Z"));
    expect(await shut({ amount: "2" })).toEqual({
      ok: false,
      provider: "jupiter",
      asOf: "2026-12-08T12:00:00.000Z",
      error: { code: "RATE_LIMIT", message: "Exit Watch is pacing Jupiter's quotes. Try again in a few seconds.", retryable: true },
    });
    expect(sent).toBe(1);
  });
});
