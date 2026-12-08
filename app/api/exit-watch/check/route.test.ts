import { beforeEach, describe, expect, it, vi } from "vitest";

/* The route's own rules: what it refuses before anything is read, that a
   holding needs a session and is read from that session's wallet and is
   always checked fresh, and that a public sample is one shared answer that
   no browser or CDN caches. The check itself is lib/exitWatch/check.test.ts. */

const session = vi.hoisted(() => ({ user: null as null | { privyDid: string; userId?: string | null; solanaAddress: string | null } }));
const sealing = vi.hoisted(() => ({ fails: false, sealedFor: [] as string[] }));
const calls = vi.hoisted(() => ({ holding: [] as Array<[string, string]>, run: 0 }));

vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/exitWatch/seal", () => ({
  sealCheck: (userId: string) => {
    if (sealing.fails) throw new Error("CREDENTIALS_ENC_KEY is missing");
    sealing.sealedFor.push(userId);
    return `seal-for-${userId}`;
  },
}));
vi.mock("@/lib/exitWatch/check", () => ({
  USDC_MINT: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  mintDecimals: async () => 6,
  samplePosition: async (sample: { id: string; mint: string }) => ({ kind: "sample", sampleId: sample.id, mint: sample.mint }),
  holdingPosition: async (owner: string, mint: string) => {
    calls.holding.push([owner, mint]);
    return mint === "SOL" ? { kind: "holding", mint: "So11111111111111111111111111111111111111112" } : { code: "not_held", message: "This wallet holds none of that token." };
  },
  runExitCheck: async (position: unknown) => {
    calls.run += 1;
    return { kind: "exit_check", position };
  },
}));

const post = (body: unknown, ip = "203.0.113.7") =>
  new Request("http://localhost/api/exit-watch/check", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

async function route() {
  return import("@/app/api/exit-watch/check/route");
}

beforeEach(() => {
  vi.resetModules();
  session.user = null;
  calls.holding = [];
  calls.run = 0;
  sealing.fails = false;
  sealing.sealedFor = [];
});

describe("POST /api/exit-watch/check", () => {
  it("refuses a body it cannot read before reading anything", async () => {
    const { POST } = await route();
    for (const [body, code] of [["{", "invalid_body"], [{}, "invalid_body"], [{ sample: "nope" }, "unknown_sample"], [{ mint: "x" }, "invalid_mint"], [{ sample: "wif", toleranceBps: -1 }, "invalid_tolerance"]] as const) {
      const response = await POST(post(body));
      expect(response.status).toBe(400);
      expect(((await response.json()) as { code: string }).code).toBe(code);
    }
    expect(calls.run).toBe(0);
  });

  it("runs a sample for anyone, never cached by a browser or CDN", async () => {
    const { POST } = await route();
    const response = await POST(post({ sample: "goat" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ kind: "exit_check", position: { kind: "sample", sampleId: "goat" } });
  });

  it("shares one sample run among visitors, so a crowd spends one set of quotes", async () => {
    const { POST } = await route();
    const responses = await Promise.all(Array.from({ length: 25 }, (_, i) => POST(post({ sample: "wif" }, `198.51.100.${i + 1}`))));
    expect(responses.map((response) => response.status).every((status) => status === 200)).toBe(true);
    expect(calls.run).toBe(1);
    /* Another tolerance or another sample is another answer. */
    await POST(post({ sample: "wif", toleranceBps: "50" }, "198.51.100.200"));
    await POST(post({ sample: "goat" }, "198.51.100.201"));
    /* "100" and "100.0" are the same tolerance. */
    await POST(post({ sample: "wif", toleranceBps: "100.0" }, "198.51.100.202"));
    expect(calls.run).toBe(3);
  });

  it("is busy only when a run would quote past the process budget, and still hands out what is shared", async () => {
    const { POST } = await route();
    const statuses: number[] = [];
    for (let bps = 1; bps <= 21; bps += 1) statuses.push((await POST(post({ sample: "wif", toleranceBps: String(bps) }, `198.51.100.${bps}`))).status);
    expect(statuses.slice(0, 20).every((status) => status === 200)).toBe(true);
    expect(statuses[20]).toBe(429);
    expect(calls.run).toBe(20);
    /* An answer already worked out costs nothing to hand out. */
    expect((await POST(post({ sample: "wif", toleranceBps: "1" }, "198.51.100.99"))).status).toBe(200);
    expect(calls.run).toBe(20);
  });

  it("seals a check only for a signed-in account, and never for a signed-out sample", async () => {
    const { POST } = await route();
    const signedOut = (await (await POST(post({ sample: "wif" }))).json()) as Record<string, unknown>;
    expect("seal" in signedOut).toBe(false);

    session.user = { privyDid: "did:privy:a", userId: "user-a", solanaAddress: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin" };
    expect(await (await POST(post({ sample: "wif" }))).json()).toMatchObject({ seal: "seal-for-user-a" });
    expect(await (await POST(post({ mint: "SOL" }))).json()).toMatchObject({ seal: "seal-for-user-a" });

    /* No profile row (the database is unreachable): nothing to bind a seal to. */
    session.user = { privyDid: "did:privy:a", userId: null, solanaAddress: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin" };
    expect("seal" in ((await (await POST(post({ mint: "SOL" }))).json()) as Record<string, unknown>)).toBe(false);

    /* A server without the key still answers the check; it just cannot be saved. */
    session.user = { privyDid: "did:privy:a", userId: "user-a", solanaAddress: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin" };
    sealing.fails = true;
    const unsealable = await POST(post({ mint: "SOL" }));
    expect(unsealable.status).toBe(200);
    expect(await unsealable.json()).toMatchObject({ kind: "exit_check", seal: null });
    expect(sealing.sealedFor).toEqual(["user-a", "user-a"]);
  });

  it("needs a session for a holding, and reads that session's wallet", async () => {
    const { POST } = await route();
    expect((await POST(post({ mint: "SOL" }))).status).toBe(401);

    session.user = { privyDid: "did:privy:a", solanaAddress: null };
    expect((await POST(post({ mint: "SOL" }))).status).toBe(400);

    session.user = { privyDid: "did:privy:a", solanaAddress: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin" };
    expect((await POST(post({ mint: "sol" }))).status).toBe(200);
    expect(calls.holding).toEqual([["9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin", "SOL"]]);
    /* A holding is one wallet's own and is never shared: each ask is checked again. */
    expect((await POST(post({ mint: "SOL" }))).status).toBe(200);
    expect(calls.run).toBe(2);

    const missing = await POST(post({ mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" }));
    expect(missing.status).toBe(404);
    expect(((await missing.json()) as { code: string }).code).toBe("not_held");
  });

  it("caps samples per address", async () => {
    const { POST } = await route();
    const statuses: number[] = [];
    for (let i = 0; i < 7; i += 1) statuses.push((await POST(post({ sample: "wif" }, "198.51.100.9"))).status);
    expect(statuses.slice(0, 6).every((status) => status === 200)).toBe(true);
    expect(statuses[6]).toBe(429);
  });
});
