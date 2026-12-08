/* ---------------------------------------------------------------------------
   Environment.

   Every process-level secret enters the app here and nowhere else. Reading
   `process.env` directly anywhere in `lib/` or `app/api/` is a bug: it skips
   the shape check, and it makes it impossible to audit what the server needs.

   Nothing in this file may be imported from a client component. The only
   client-safe values are the `NEXT_PUBLIC_` reads, which live in `publicEnv`
   at the bottom and are deliberately kept apart from the rest.
--------------------------------------------------------------------------- */

/** Thrown by the startup check with every missing variable at once. */
export class EnvError extends Error {
  readonly missing: string[];

  constructor(missing: string[]) {
    super(
      `Missing required environment variable${missing.length === 1 ? "" : "s"}: ` +
        `${missing.join(", ")}. Copy .env.example to .env.local and fill them in.`,
    );
    this.name = "EnvError";
    this.missing = missing;
  }
}

/**
 * Required on every server boot. A missing one of these is a deployment
 * mistake, not a runtime condition, so `assertServerEnv` fails the process
 * rather than letting the first request discover it.
 */
const REQUIRED = [
  "ANTHROPIC_API_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_PRIVY_APP_ID",
  "PRIVY_APP_SECRET",
  "CREDENTIALS_ENC_KEY",
] as const;

/**
 * Not required to boot, but required by the feature that reads them. Each is
 * checked at its own call site with a message naming what it disables — the
 * Telegram surface is optional, and so is Gemini fallback.
 */
type OptionalKey =
  | "ANTHROPIC_MODEL"
  | "ANTHROPIC_EFFORT"
  | "PYTH_API_KEY"
  | "PYTH_API_URL"
  | "GEMINI_API_KEY"
  | "GEMINI_MODEL"
  | "GEMINI_TRANSCRIBE_MODEL"
  | "GEMINI_TTS_MODEL"
  | "PRIVY_VERIFICATION_KEY"
  | "SOLANA_RPC_URL"
  | "ETHEREUM_RPC_URL"
  | "BASE_RPC_URL"
  | "ARBITRUM_RPC_URL"
  | "BSC_RPC_URL"
  | "ROBINHOOD_RPC_URL"
  | "SUI_GRAPHQL_URL"
  | "TELEGRAM_BOT_TOKEN"
  | "TELEGRAM_BOT_USERNAME"
  | "TELEGRAM_WEBHOOK_SECRET"
  | "UPSTASH_REDIS_REST_URL"
  | "UPSTASH_REDIS_REST_TOKEN"
  | "AGENT_MAX_RUNS_PER_DAY"
  | "APP_URL"
  | "SEC_USER_AGENT"
  | "SEC_MAX_RPS"
  /* CoinGecko, Elyra's price of record (lib/providers/coingecko.ts): a paid
     plan's key, else a Demo key, else the keyless public API. */
  | "COINGECKO_PRO_API_KEY"
  | "COINGECKO_API_KEY"
  | "TOKENOMIST_API_KEY"
  | "COINMARKETCAL_API_KEY"
  /* The Desk (lib/desk/roster.ts): each seat's key and model. */
  | "COHERE_API_KEY"
  | "GROQ_API_KEY"
  | "OPENROUTER_API_KEY"
  | "MISTRAL_API_KEY"
  | "OPENAI_API_KEY"
  | "DESK_CHAIR_MODEL"
  | "DESK_STRATEGIST_MODEL"
  | "DESK_STRUCTURE_MODEL"
  | "DESK_RISK_MODEL"
  | "DESK_POSITIONING_MODEL"
  | "DESK_CROSS_MARKET_MODEL"
  | "DESK_QUANT_MODEL"
  | "DESK_CONTRARIAN_MODEL"
  | "DESK_SECOND_OPINION_MODEL"
  | "DESK_GENERALIST_MODEL";

type RequiredKey = (typeof REQUIRED)[number];

function read(key: string): string | undefined {
  const value = process.env[key];
  /* Treat whitespace-only as absent: a key left as `FOO=` in a .env file
     arrives as "" and would otherwise pass a truthiness check downstream. */
  return value && value.trim().length > 0 ? value.trim() : undefined;
}

/** A required variable. Throws if it is absent — callers never handle that. */
export function required(key: RequiredKey): string {
  const value = read(key);
  if (value === undefined) throw new EnvError([key]);
  return value;
}

/** An optional variable, absent when the feature that needs it is unused. */
export type { OptionalKey };

export function optional(key: OptionalKey): string | undefined {
  return read(key);
}

/**
 * An optional variable that the caller cannot proceed without. `feature` names
 * what stops working, so the error explains itself in a log with no context.
 */
export function requireFor(key: OptionalKey, feature: string): string {
  const value = read(key);
  if (value === undefined) {
    throw new EnvError([`${key} (needed for ${feature})`]);
  }
  return value;
}

/** Every missing required variable, reported together rather than one per boot. */
export function assertServerEnv(): void {
  const missing = REQUIRED.filter((key) => read(key) === undefined);
  if (missing.length > 0) throw new EnvError([...missing]);

  /* Two required variables have a *shape* that matters. Both fail far from
     the mistake if left unchecked — the encryption key deep inside a decrypt,
     the Privy app id inside a client render that takes down every prerendered
     page with it. Check them where they still read as configuration errors. */
  assertEncryptionKey();
  assertPrivyAppId();
}

/**
 * A Privy app id is exactly 25 characters, and the provider throws on
 * anything else — during a static prerender that failure surfaces as a
 * build error on an unrelated page, with nothing pointing back to the env.
 */
export const PRIVY_APP_ID_LENGTH = 25;

export function assertPrivyAppId(): void {
  const appId = required("NEXT_PUBLIC_PRIVY_APP_ID");
  if (appId.length !== PRIVY_APP_ID_LENGTH) {
    throw new EnvError([
      `NEXT_PUBLIC_PRIVY_APP_ID (must be exactly ${PRIVY_APP_ID_LENGTH} ` +
        `characters, got ${appId.length}; copy it from the Privy dashboard)`,
    ]);
  }
}

/**
 * `CREDENTIALS_ENC_KEY` must decode to exactly 32 bytes — AES-256-GCM takes
 * nothing else. Base64 or hex, so `openssl rand -base64 32` works directly.
 */
export function assertEncryptionKey(): void {
  const raw = required("CREDENTIALS_ENC_KEY");
  const bytes = decodeKey(raw);
  if (bytes === null) {
    throw new EnvError([
      "CREDENTIALS_ENC_KEY (must be base64 or hex; run `openssl rand -base64 32`)",
    ]);
  }
  if (bytes.length !== 32) {
    throw new EnvError([
      `CREDENTIALS_ENC_KEY (must decode to 32 bytes, got ${bytes.length}; ` +
        "run `openssl rand -base64 32`)",
    ]);
  }
}

/** Base64 or hex to bytes. Null when the string is neither. */
export function decodeKey(raw: string): Buffer | null {
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  try {
    const buf = Buffer.from(raw, "base64");
    /* Node's base64 decoder never throws — it skips invalid characters — so
       a round trip is the only way to know the input was really base64. */
    if (buf.toString("base64").replace(/=+$/, "") !== raw.replace(/=+$/, "")) {
      return null;
    }
    return buf;
  } catch {
    return null;
  }
}

/** Runs per user per UTC day. Past this, `runAgent` refuses. */
export function maxRunsPerDay(): number {
  const raw = optional("AGENT_MAX_RUNS_PER_DAY");
  if (raw === undefined) return 100;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 100;
}

/** Absolute origin, for the Telegram deep link and the webhook registration. */
export function appUrl(): string {
  return optional("APP_URL") ?? "http://localhost:3000";
}

/* ---------------------------------------------------------------------------
   Client-safe values.

   These are the only environment reads that may cross into the browser. They
   are `NEXT_PUBLIC_` and inlined at build time, so they must be written as
   full literal property accesses — `process.env[key]` is not substituted.
--------------------------------------------------------------------------- */

export const publicEnv = {
  privyAppId: process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  /**
   * NOT `SOLANA_RPC_URL`, and not a smaller version of the same mistake.
   *
   * That one is server-only for a stated reason: it is a paid endpoint, and
   * a URL in client code is a URL anyone can drain the quota with. This is a
   * different variable entirely, for a need that is genuinely the browser's —
   * `PrivyClientProvider` hands it to Privy's Solana wallet-standard hooks
   * (`useSignTransaction` and the rest), which reach an RPC directly from the
   * browser for their own signing/simulation flow and throw
   * "No RPC configuration found for chain solana:mainnet" with nothing
   * configured at all, paid or not.
   *
   * Falls back to Solana's public mainnet endpoint, but only so that the
   * hooks have SOMETHING to construct and the app does not crash on mount.
   * That endpoint is not usable for the flow this variable exists for: it
   * answers HTTP 403 to any request carrying a browser `Origin` header (plain
   * curl gets 200 — this was checked, not assumed), so with this unset every
   * transfer reaches Privy's confirm modal and dies there with "There was an
   * error preparing your transaction" and a `SolanaError: HTTP error (403)`
   * in the console. Treat it as required for signing. Point it at a
   * browser-safe key of your own — a SEPARATE, domain-restricted key from the
   * same provider, never the paid `SOLANA_RPC_URL` itself.
   *
   * `||` rather than `??`, matching `read()` above: a `NEXT_PUBLIC_SOLANA_RPC_URL=`
   * left empty (which is how `.env.example` ships it) must fall back, not
   * build an RPC client against "".
   */
  solanaRpcUrl:
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim() ||
    "https://api.mainnet-beta.solana.com",
} as const;
