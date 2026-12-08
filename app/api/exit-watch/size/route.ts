import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { mintDecimals, USDC_MINT } from "@/lib/exitWatch/check";
import { toDecimalString } from "@/lib/exitWatch/decimal";
import { parseSizeRequest } from "@/lib/exitWatch/request";
import { parseBuyInputs, USDC_DECIMALS } from "@/lib/exitWatch/roundTrip";
import { BUY_SAMPLE_INPUTS, sampleById } from "@/lib/exitWatch/samples";
import { keepSample, shareResult } from "@/lib/exitWatch/shared";
import { resolveBuyToken, runRoundTrip, type BuyChoice } from "@/lib/exitWatch/sizeBuy";
import type { RoundTripEstimate } from "@/lib/exitWatch/types";
import { PassportError } from "@/lib/passport/server";
import { rateLimited } from "@/lib/personalized/session";
import { RpcUnconfiguredError } from "@/lib/solana/rpc";

/* ---------------------------------------------------------------------------
   POST /api/exit-watch/size — Size a buy: a round-trip estimate per USDC
   amount. Read-only.

     { "sample": "wif" }                                   demo, fixed sizes
     { "symbol": "JUP", "inputsUsdc": ["100", "1000"] }    signed in
     { "mint": "<mint>" | "SOL", "inputsUsdc": [...] }     signed in
     { ..., "toleranceBps": "100" }                        optional, 0 to 10,000

   For each amount, two indicative quotes: USDC → token, then token → USDC
   for the first quote's exact output (lib/exitWatch/sizeBuy.ts). Nothing is
   signed, built or stored, and no figure includes Solana network fees.

   The same limits as an exit check, kept apart from it per caller — a demo
   by address, anything else by account — and the same process-wide budget,
   which every Exit Watch request shares: three sizes are six quotes, about
   what a five-size exit curve spends. A sample's estimate is the same for
   every visitor, so one run is shared for a short time
   (lib/exitWatch/shared.ts) and only a run that quotes counts against it.
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SAMPLE_PER_MINUTE = 6;
const USER_PER_MINUTE = 10;
/** Shared with exit checks and scans (app/api/exit-watch/check/route.ts). */
const ALL_PER_MINUTE = 20;

/** The process-wide budget is spent: thrown inside a shared run so nothing is kept. */
class Busy extends Error {}

type Refusal = { refusal: [status: number, code: string, error: string] };

/** A sample run that ended in a refusal: passed out of the shared run, never kept. */
class Refused extends Error {
  constructor(readonly refusal: Refusal["refusal"]) {
    super("refused");
  }
}

function refuse(status: number, code: string, error: string): NextResponse {
  return NextResponse.json({ error, code }, { status, headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse(400, "invalid_body", "Expected a JSON object.");
  }
  const parsed = parseSizeRequest(body);
  if ("error" in parsed) return refuse(400, parsed.code, parsed.error);

  let choice: BuyChoice;
  let inputs: bigint[];
  if (parsed.kind === "sample") {
    const caller = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    if (rateLimited(`exit-size:ip:${caller}`, SAMPLE_PER_MINUTE)) return refuse(429, "rate_limited", "Too many estimates. Try again in a minute.");
    const sample = sampleById(parsed.sampleId);
    if (sample === null) return refuse(400, "unknown_sample", "There is no sample by that name.");
    const fixed = parseBuyInputs([...BUY_SAMPLE_INPUTS]);
    if ("error" in fixed) return refuse(500, "upstream", "The demo's sizes are misconfigured.");
    choice = { kind: "sample", sample };
    inputs = fixed.amounts;
  } else {
    const user = await getSessionUser(request);
    if (user === null) return refuse(401, "unauthorized", "Sign in to size a buy of any token. The samples work without signing in.");
    if (rateLimited(`exit-size:user:${user.privyDid}`, USER_PER_MINUTE)) return refuse(429, "rate_limited", "Too many estimates. Try again in a minute.");
    choice = parsed.kind === "symbol" ? { kind: "symbol", symbol: parsed.symbol } : { kind: "mint", mint: parsed.mint };
    inputs = parsed.inputs;
  }
  if (choice.kind !== "sample" && rateLimited("exit-check:all", ALL_PER_MINUTE)) return refuse(429, "rate_limited", "Exit Watch is busy. Try again in a minute.");

  /* Everything that reads the chain or quotes. A refusal comes back as its reason, so each caller builds its own response. */
  const estimateFor = async (): Promise<RoundTripEstimate | Refusal> => {
    const token = await resolveBuyToken(choice);
    if ("code" in token) return { refusal: [400, token.code, token.message] };
    const usdcDecimals = await mintDecimals(USDC_MINT);
    /* The inputs were validated at USDC's six places; a chain that says otherwise is not one to quote against. */
    if (usdcDecimals !== USDC_DECIMALS) return { refusal: [502, "mint_unreadable", "USDC's mint did not read as expected. Try again shortly."] };
    return runRoundTrip(token, inputs, parsed.tolerance, usdcDecimals);
  };

  try {
    let answer: RoundTripEstimate | Refusal;
    if (choice.kind === "sample") {
      answer = await shareResult(
        `size:${choice.sample.id}|${toDecimalString(parsed.tolerance)}`,
        async () => {
          if (rateLimited("exit-check:all", ALL_PER_MINUTE)) throw new Busy();
          const result = await estimateFor();
          /* A refusal is not an answer to share. */
          if ("refusal" in result) throw new Refused(result.refusal);
          return result;
        },
        keepSample,
      );
    } else {
      answer = await estimateFor();
    }
    if ("refusal" in answer) return refuse(...answer.refusal);
    return NextResponse.json(answer, { headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    if (error instanceof Busy) return refuse(429, "rate_limited", "Exit Watch is busy. Try again in a minute.");
    if (error instanceof Refused) return refuse(...error.refusal);
    if (error instanceof RpcUnconfiguredError) return refuse(503, "rpc_unconfigured", "Solana is not configured on this server.");
    if (error instanceof PassportError) {
      /* 404 and 422 are the address: nothing there, or not a mint. The rest is the network. */
      if (error.status === 404 || error.status === 422) return refuse(400, "not_a_mint", error.message);
      return refuse(error.status === 503 ? 503 : 502, "mint_unreadable", error.message);
    }
    return refuse(502, "chain_unavailable", "The Solana network could not be read. Try again shortly.");
  }
}
