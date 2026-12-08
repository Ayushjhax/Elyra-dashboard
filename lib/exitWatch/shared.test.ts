import { beforeEach, describe, expect, it } from "vitest";
import { clearShared, keepSample, SHARE_COMPLETE_MS, SHARE_DEGRADED_MS, shareResult } from "@/lib/exitWatch/shared";

/* A public sample's result is worked out once and handed to everyone who
   asks within its time, unchanged; failures are never kept. */

let clock = 1_000_000;
const now = () => clock;

beforeEach(() => {
  clearShared();
  clock = 1_000_000;
});

describe("shareResult", () => {
  it("runs once for callers who arrive together, and hands them the same result", async () => {
    let runs = 0;
    let release: (value: { status: string; checkedAt: number }) => void = () => {};
    const run = () => {
      runs += 1;
      return new Promise<{ status: string; checkedAt: number }>((resolve) => {
        release = resolve;
      });
    };
    const first = shareResult("wif|100", run, keepSample, now);
    const second = shareResult("wif|100", run, keepSample, now);
    release({ status: "complete", checkedAt: clock });
    const [a, b] = await Promise.all([first, second]);
    expect(runs).toBe(1);
    expect(b).toBe(a);
  });

  it("keeps a complete result for a minute and a partial one for 15 seconds", async () => {
    let runs = 0;
    const run = (status: string) => async () => ({ status, run: (runs += 1) });

    await shareResult("wif|100", run("complete"), keepSample, now);
    clock += SHARE_COMPLETE_MS - 1;
    expect((await shareResult("wif|100", run("complete"), keepSample, now)).run).toBe(1);
    clock += 1;
    expect((await shareResult("wif|100", run("complete"), keepSample, now)).run).toBe(2);

    await shareResult("goat|100", run("partial"), keepSample, now);
    clock += SHARE_DEGRADED_MS - 1;
    expect((await shareResult("goat|100", run("partial"), keepSample, now)).run).toBe(3);
    clock += 1;
    expect((await shareResult("goat|100", run("partial"), keepSample, now)).run).toBe(4);
  });

  it("keeps samples and tolerances apart", async () => {
    let runs = 0;
    const run = async () => ({ status: "complete", run: (runs += 1) });
    await shareResult("wif|100", run, keepSample, now);
    await shareResult("wif|50", run, keepSample, now);
    await shareResult("goat|100", run, keepSample, now);
    expect(runs).toBe(3);
  });

  it("forgets a run that throws, so the next caller tries again", async () => {
    await expect(shareResult("wif|100", async () => Promise.reject(new Error("busy")), keepSample, now)).rejects.toThrow("busy");
    expect(await shareResult("wif|100", async () => ({ status: "complete" }), keepSample, now)).toEqual({ status: "complete" });
  });

  it("stays bounded however many tolerances callers ask for", async () => {
    let runs = 0;
    const run = async () => ({ status: "complete", run: (runs += 1) });
    for (let bps = 0; bps < 200; bps += 1) await shareResult(`wif|${bps}`, run, keepSample, now);
    expect(runs).toBe(200);
    /* The most recent ones are still shared; the oldest were let go. */
    expect((await shareResult("wif|199", run, keepSample, now)).run).toBe(200);
    expect((await shareResult("wif|0", run, keepSample, now)).run).toBe(201);
  });
});
