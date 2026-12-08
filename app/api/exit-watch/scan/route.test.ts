import { beforeEach, describe, expect, it, vi } from "vitest";

/* The scan route's own rules: it reads only the session's wallet, refuses
   before reading anything it cannot use, caps scans per person, and caches
   nothing. The scan itself is lib/exitWatch/check.test.ts. */

const session = vi.hoisted(() => ({ user: null as null | { privyDid: string; solanaAddress: string | null } }));
const calls = vi.hoisted(() => ({ scans: [] as Array<[string, string]>, fail: null as null | Error }));

vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/exitWatch/check", () => ({
  USDC_MINT: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  mintDecimals: async () => 6,
  runExitScan: async (owner: string, tolerance: { n: bigint; s: number }) => {
    if (calls.fail !== null) throw calls.fail;
    calls.scans.push([owner, `${tolerance.n}e-${tolerance.s}`]);
    return { kind: "exit_scan", owner, rows: [] };
  },
}));

const WALLET = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

const post = (body?: unknown) =>
  new Request("http://localhost/api/exit-watch/scan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

async function route() {
  return import("@/app/api/exit-watch/scan/route");
}

async function code(response: Response): Promise<string> {
  return ((await response.json()) as { code: string }).code;
}

beforeEach(() => {
  vi.resetModules();
  session.user = null;
  calls.scans = [];
  calls.fail = null;
});

describe("POST /api/exit-watch/scan", () => {
  it("refuses a body it cannot read, before the session or the chain", async () => {
    const { POST } = await route();
    for (const [body, expected] of [["{", "invalid_body"], ["[]", "invalid_body"], [{ toleranceBps: "10001" }, "invalid_tolerance"], [{ toleranceBps: "1.23456" }, "invalid_tolerance"]] as const) {
      const response = await POST(post(body));
      expect(response.status).toBe(400);
      expect(await code(response)).toBe(expected);
    }
    expect(calls.scans).toEqual([]);
  });

  it("needs a session with a Solana wallet", async () => {
    const { POST } = await route();
    const signedOut = await POST(post());
    expect(signedOut.status).toBe(401);
    expect(await code(signedOut)).toBe("unauthorized");

    session.user = { privyDid: "did:privy:a", solanaAddress: null };
    const walletless = await POST(post());
    expect(walletless.status).toBe(400);
    expect(await code(walletless)).toBe("no_wallet");
    expect(calls.scans).toEqual([]);
  });

  it("scans the session's own wallet at the default tolerance, uncached", async () => {
    session.user = { privyDid: "did:privy:a", solanaAddress: WALLET };
    const { POST } = await route();
    const response = await POST(post());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ kind: "exit_scan", owner: WALLET });
    /* An address in the body is not a field the route reads. */
    await POST(post({ toleranceBps: "50", owner: "someoneElse" }));
    expect(calls.scans).toEqual([
      [WALLET, "100e-0"],
      [WALLET, "50e-0"],
    ]);
  });

  it("caps scans per person", async () => {
    session.user = { privyDid: "did:privy:capped", solanaAddress: WALLET };
    const { POST } = await route();
    const statuses: number[] = [];
    for (let index = 0; index < 5; index += 1) statuses.push((await POST(post())).status);
    expect(statuses).toEqual([200, 200, 200, 200, 429]);
  });

  it("names a chain failure without leaking it", async () => {
    session.user = { privyDid: "did:privy:b", solanaAddress: WALLET };
    calls.fail = new Error("socket hang up at 10.0.0.3");
    const { POST } = await route();
    const response = await POST(post());
    expect(response.status).toBe(502);
    const json = (await response.json()) as { code: string; error: string };
    expect(json.code).toBe("chain_unavailable");
    expect(json.error).not.toContain("10.0.0.3");
  });
});
