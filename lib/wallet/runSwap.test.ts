import { describe, expect, it, vi } from "vitest";
import { CANCELLED } from "@/lib/wallet/flows";
import { runSwap, type BuiltSwap } from "@/lib/wallet/runSwap";

/* The website's one swap path, with a mock fetcher and a mock wallet: what
   it sends to submit, what a cancelled signature does, and that an
   Exit Watch sale adds only its order id to what an ordinary swap sends. */

const ACTION = { id: "req-1", kind: "swap", summary: "", fields: [], readiness: "ready", reason: null, warnings: [], preparedAt: "2026-12-08T12:00:00.000Z" };
const BYTES = "AQID";

function fetcher(built: BuiltSwap & { status?: number }, submitted: Record<string, unknown> = { executed: true, signature: "sig-1" }) {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const send = vi.fn(async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ url, body });
    if (url === "/api/swap/build") return new Response(JSON.stringify(built), { status: built.status ?? 200 });
    return new Response(JSON.stringify(submitted), { status: submitted.executed === true ? 200 : 502 });
  });
  return { send, calls };
}

const sign = async (bytes: Uint8Array) => Uint8Array.from([...bytes, 9]);

describe("runSwap", () => {
  it("sends an ordinary swap's signed bytes and quote, and nothing else", async () => {
    const { send, calls } = fetcher({ action: ACTION as never, unsignedTransaction: BYTES, quoteRef: "req-1" });
    const result = await runSwap(send, sign, { fromSymbol: "WIF", toSymbol: "USDC", amount: "250" });
    expect(result).toMatchObject({ ok: true, signature: "sig-1" });
    expect(result.ok && result.exitWatch).toBeFalsy();
    expect(Object.keys(calls[1].body).sort()).toEqual(["quoteRef", "signedTransaction"]);
  });

  it("names an Exit Watch sale's selection to build and its recorded order to submit", async () => {
    const link = { linked: true as const, orderId: "order-1", inAmount: "250000000", outAmount: "246500000", minOutAmount: null, slippageBps: null, priceImpactPct: null, feeBps: null, feeMint: null, router: null, routeLabels: [], networkFees: null, quotedAt: "2026-12-08T12:00:00.000Z", expiresAt: "2026-12-08T12:01:00.000Z", benchmark: null };
    const { send, calls } = fetcher(
      { action: ACTION as never, unsignedTransaction: BYTES, quoteRef: "req-1", exitWatch: link },
      { executed: true, signature: "sig-1", exitWatch: { orderId: "order-1", signature: "sig-1", recorded: true } },
    );
    const result = await runSwap(send, sign, { fromSymbol: "WIF", toSymbol: "USDC", amount: "250", exitWatchSelection: "selection-1" });
    expect(calls[0].body.exitWatchSelection).toBe("selection-1");
    expect(calls[1].body).toMatchObject({ quoteRef: "req-1", exitWatchOrder: "order-1" });
    expect(result).toMatchObject({ ok: true, exitWatch: { orderId: "order-1", recorded: true } });
  });

  it("sends no order id when the build linked nothing", async () => {
    const { send, calls } = fetcher({ action: ACTION as never, unsignedTransaction: BYTES, quoteRef: "req-1", exitWatch: { linked: false, code: "unsupported_route", reason: "" } });
    await runSwap(send, sign, { fromSymbol: "WIF", toSymbol: "USDC", amount: "250", exitWatchSelection: "selection-1" });
    expect(calls[1].body).not.toHaveProperty("exitWatchOrder");
  });

  it("submits nothing when the person cancels in their wallet", async () => {
    const { send, calls } = fetcher({ action: ACTION as never, unsignedTransaction: BYTES, quoteRef: "req-1", exitWatch: { linked: true, orderId: "order-1" } as never });
    const result = await runSwap(send, async () => {
      throw new Error("User rejected the request.");
    }, { fromSymbol: "WIF", toSymbol: "USDC", amount: "250", exitWatchSelection: "selection-1" });
    expect(result).toMatchObject({ ok: false, cancelled: true, error: CANCELLED });
    expect(calls.map((call) => call.url)).toEqual(["/api/swap/build"]);
  });

  it("passes the server's refusal code on, before anything is signed", async () => {
    const { send } = fetcher({ status: 409, error: "This swap is no longer the size you checked.", code: "selection_mismatch" } as never);
    const signer = vi.fn(sign);
    const result = await runSwap(send, signer, { fromSymbol: "WIF", toSymbol: "USDC", amount: "200", exitWatchSelection: "selection-1" });
    expect(result).toMatchObject({ ok: false, cancelled: false, code: "selection_mismatch" });
    expect(signer).not.toHaveBeenCalled();
  });

  it("passes a submit refusal's code on too", async () => {
    const { send } = fetcher(
      { action: ACTION as never, unsignedTransaction: BYTES, quoteRef: "req-1", exitWatch: { linked: true, orderId: "order-1" } as never },
      { executed: false, error: "This quote is more than a minute old, so it was not sent.", code: "stale_quote" },
    );
    const result = await runSwap(send, sign, { fromSymbol: "WIF", toSymbol: "USDC", amount: "250", exitWatchSelection: "selection-1" });
    expect(result).toMatchObject({ ok: false, code: "stale_quote" });
  });
});
