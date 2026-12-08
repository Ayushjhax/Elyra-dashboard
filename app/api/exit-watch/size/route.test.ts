import { beforeEach, describe, expect, it, vi } from "vitest";

/* The Size a buy route's own rules: a sample runs for anyone at its fixed
   sizes, anything else needs a session, bodies are refused before anything
   is read, callers are capped, nothing is cached, and failures are named
   without leaking. The round trip itself is lib/exitWatch/sizeBuy.test.ts. */

const session = vi.hoisted(() => ({ user: null as null | { privyDid: string; solanaAddress: string | null } }));
const calls = vi.hoisted(() => ({
  runs: [] as Array<{ choice: unknown; inputs: string[]; tolerance: string }>,
  usdcDecimals: 6,
  fail: null as null | Error,
}));

vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/exitWatch/check", () => ({
  USDC_MINT: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  mintDecimals: async () => calls.usdcDecimals,
}));
vi.mock("@/lib/exitWatch/sizeBuy", () => ({
  resolveBuyToken: async (choice: { kind: string; symbol?: string }) => {
    if (calls.fail !== null) throw calls.fail;
    if (choice.kind === "symbol" && choice.symbol === "USDC") return { code: "already_usdc", message: "A buy is sized in USDC, so it cannot buy USDC." };
    return { choice };
  },
  runRoundTrip: async (token: { choice: unknown }, inputs: bigint[], tolerance: { n: bigint; s: number }) => {
    calls.runs.push({ choice: token.choice, inputs: inputs.map(String), tolerance: `${tolerance.n}e-${tolerance.s}` });
    return { kind: "round_trip", rows: [] };
  },
}));

const MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";

const post = (body?: unknown, ip = "203.0.113.7") =>
  new Request("http://localhost/api/exit-watch/size", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

async function route() {
  return import("@/app/api/exit-watch/size/route");
}

async function code(response: Response): Promise<string> {
  return ((await response.json()) as { code: string }).code;
}

beforeEach(() => {
  vi.resetModules();
  session.user = null;
  calls.runs = [];
  calls.usdcDecimals = 6;
  calls.fail = null;
});

describe("POST /api/exit-watch/size", () => {
  it("refuses a body it cannot read, before the session or any quote", async () => {
    const { POST } = await route();
    for (const [body, expected] of [
      ["{", "invalid_body"],
      ["[]", "invalid_body"],
      [{}, "invalid_body"],
      [{ sample: "wif", inputsUsdc: ["5"] }, "invalid_body"],
      [{ sample: "nope" }, "unknown_sample"],
      [{ mint: MINT }, "invalid_inputs"],
      [{ mint: MINT, inputsUsdc: ["1", "2", "3", "4"] }, "invalid_inputs"],
      [{ mint: MINT, inputsUsdc: ["0.5"] }, "invalid_inputs"],
      [{ mint: "not a mint", inputsUsdc: ["10"] }, "invalid_mint"],
      [{ sample: "wif", toleranceBps: "10001" }, "invalid_tolerance"],
    ] as const) {
      const response = await POST(post(body));
      expect(response.status).toBe(400);
      expect(await code(response)).toBe(expected);
    }
    expect(calls.runs).toEqual([]);
  });

  it("runs a sample for anyone, at the fixed sizes, never cached by a browser or CDN", async () => {
    const { POST } = await route();
    const response = await POST(post({ sample: "wif", toleranceBps: "50" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ kind: "round_trip" });
    expect(calls.runs).toEqual([{ choice: expect.objectContaining({ kind: "sample" }), inputs: ["1000000000", "10000000000", "50000000000"], tolerance: "50e-0" }]);
  });

  it("needs a session for a symbol or a mint", async () => {
    const { POST } = await route();
    for (const body of [{ symbol: "JUP", inputsUsdc: ["100"] }, { mint: MINT, inputsUsdc: ["100"] }]) {
      const response = await POST(post(body));
      expect(response.status).toBe(401);
      expect(await code(response)).toBe("unauthorized");
    }
    expect(calls.runs).toEqual([]);

    session.user = { privyDid: "did:privy:a", solanaAddress: null };
    const signedIn = await POST(post({ mint: MINT, inputsUsdc: ["5000", "100"] }));
    expect(signedIn.status).toBe(200);
    expect(calls.runs).toEqual([{ choice: { kind: "mint", mint: MINT }, inputs: ["100000000", "5000000000"], tolerance: "100e-0" }]);
  });

  it("refuses USDC as the token to buy", async () => {
    session.user = { privyDid: "did:privy:a", solanaAddress: null };
    const { POST } = await route();
    const response = await POST(post({ symbol: "usdc", inputsUsdc: ["100"] }));
    expect(response.status).toBe(400);
    expect(await code(response)).toBe("already_usdc");
  });

  it("shares one sample estimate among visitors, and never a holding's", async () => {
    const { POST } = await route();
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => POST(post({ sample: "wif" }, `198.51.100.${i + 1}`))));
    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(calls.runs).toHaveLength(1);
    await POST(post({ sample: "goat" }, "198.51.100.50"));
    expect(calls.runs).toHaveLength(2);

    session.user = { privyDid: "did:privy:a", solanaAddress: null };
    await POST(post({ mint: MINT, inputsUsdc: ["100"] }));
    await POST(post({ mint: MINT, inputsUsdc: ["100"] }));
    expect(calls.runs).toHaveLength(4);
  });

  it("caps demo runs per address", async () => {
    const { POST } = await route();
    const statuses: number[] = [];
    for (let index = 0; index < 7; index += 1) statuses.push((await POST(post({ sample: "goat" }, "198.51.100.9"))).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429]);
  });

  it("refuses to quote against a USDC mint that does not read as six places", async () => {
    calls.usdcDecimals = 9;
    const { POST } = await route();
    const response = await POST(post({ sample: "wif" }));
    expect(response.status).toBe(502);
    expect(await code(response)).toBe("mint_unreadable");
    expect(calls.runs).toEqual([]);
  });

  it("names an address that is not a mint, and a chain failure without leaking it", async () => {
    session.user = { privyDid: "did:privy:b", solanaAddress: null };
    const { PassportError } = await import("@/lib/passport/server");
    calls.fail = new PassportError("That address is not a token mint.", 422);
    const { POST } = await route();
    const notMint = await POST(post({ mint: MINT, inputsUsdc: ["100"] }));
    expect(notMint.status).toBe(400);
    expect(await code(notMint)).toBe("not_a_mint");

    calls.fail = new Error("socket hang up at 10.0.0.3");
    const broken = await POST(post({ mint: MINT, inputsUsdc: ["100"] }));
    expect(broken.status).toBe(502);
    const json = (await broken.json()) as { code: string; error: string };
    expect(json.code).toBe("chain_unavailable");
    expect(json.error).not.toContain("10.0.0.3");
  });
});
