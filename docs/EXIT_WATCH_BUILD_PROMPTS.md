# Elyra Exit Watch · Claude Code build prompts

Build a web-first entry for [Long Tail · Trading & Financial Markets](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data) inside the existing Elyra dashboard. Exit Watch helps a Solana trader size a position, track the cost of exiting it, and verify what a completed sale returned.

## How to use this file

Open Claude Code in the Elyra repo. Paste the starter prompt first. After Claude maps the repo, paste one numbered prompt at a time. The parts build on one another. Keep the same Claude session when convenient. In a new session, paste the part you want and tell Claude which parts passed their acceptance checks.

```text
Read docs/EXIT_WATCH_BUILD_PROMPTS.md and AGENTS.md. This is the web-first Elyra Exit Watch build for the Long Tail Trading & Financial Markets track. Work only on the part I paste. Apply the shared requirements in the playbook, use the installed Next.js documentation and reuse existing Elyra code where it fits. Start with Part 0 and report the repo map. I'll paste the implementation parts one at a time.
```

| Milestone | Parts | What you can show |
| --- | --- | --- |
| 1. Measure | 0–2 | Run a live exit curve for a Solana holding or sample position. |
| 2. Size and monitor | 3–5 | Compare entry sizes, trace the pool evidence, see history, and receive a liquidity alert. |
| 3. Execute and verify | 6–7 | Review a wallet-signed sale and see its verified execution receipt. |
| 4. Submit | 8–9 | Hand judges a working web entry, public demo, and clear setup. Part 9 is optional. |

For the shortest complete trading demo, finish Parts 0–2, 4, 6, 7, and 8 first. Parts 3 and 5 plug into that flow once it works. Part 4 delivers a clickable pool evidence panel and repeatable comparisons. Part 7 delivers the receipt that ties the whole entry together.

## Shared requirements for every implementation part

- Work in the existing Next.js app, with `/exit-watch` as the entry point and a Portfolio shortcut for eligible Solana holdings. Follow `AGENTS.md` and read the relevant guide under `node_modules/next/dist/docs/` before editing Next.js code. Use the repo's existing styling, auth, request, database, and test patterns. Keep changes to existing call sites additive.
- Use Solana mainnet token data by mint address. On-chain RPC balances are authoritative for what a signed-in user holds. CoinGecko is the price and pool reference. Jupiter supplies indicative quotes and, through the existing swap flow, the fresh order preview. Solana RPC is authoritative for settled amounts. Label the sources and timestamps wherever users see figures. Link to [CoinGecko attribution guidance](https://brand.coingecko.com/resources/attribution-guide).
- Keep API credentials in server-only code. Add the new `COINGECKO_PRO_API_KEY` name to `.env.example` with an empty value. Preserve the existing `COINGECKO_API_KEY` Demo integration. Avoid printing or copying real credentials. Public demo traffic uses a small fixed set of example positions, request limits, and bounded work. Fetch live data for those examples and label their quantities as samples.
- Treat missing prices, missing routes, upstream errors, and stale data as distinct states. Preserve good parts of a partially successful check. Use decimal strings in API payloads and integer base units for token amounts. Keep fractional and threshold calculations precise and round at display time. Normalize reference and proceeds to the same currency using a CoinGecko USDC/USD price. Use fetch timestamps unless the provider supplies an observation timestamp.
- Authentication and wallet ownership come from the verified session. Keep user snapshots, rules, and receipts scoped to their owner. For new tables use a forward migration and the repo's row-level security and service-role conventions. Follow `supabase/README.md` and regenerate the migration bundle if the repo workflow requires it. Apply migrations to a local or test database for verification.
- Use fixtures for tests and clearly label any fixture or replay in the demo. Exchange quotes and wallet approvals are separate stages. Leave transaction review and submission in Elyra's existing guarded wallet flow. Use mock wallet and RPC tests locally. A real mainnet demo swap is a manual action the user signs in the existing UI.
- End each part with the files changed, commands run and their actual results, and one short verification step. Run focused checks for the changed behavior and `pnpm typecheck` for TypeScript changes. Run broad checks in Part 8. Report missing credentials or live environments separately from code results. Use the user's repository authorization for deployment, production changes, and publishing.

## Part 0 · Map the repo and lock the contracts

```text
Implement Part 0 of docs/EXIT_WATCH_BUILD_PROMPTS.md as a read-only repo review. Read AGENTS.md and map the existing authenticated portfolio, exact Solana balances, swap build/sign/submit, transaction verification, server-only provider fetches, rate limits, migrations, and scheduler. Inspect app/portfolio/page.tsx, components/portfolio/PortfolioDrawer.tsx, lib/solana/{holdings,amount,rpc}.ts, lib/providers/{coingecko,jupiter}.ts, components/assets/SwapDialog.tsx, lib/wallet/runSwap.ts, and app/api/notifications/deliver/route.ts. Find the closest existing tests and auth helpers.

Confirm the actual Jupiter quote-only and guarded execution contracts from official docs. Confirm the CoinGecko Pro on-chain price and top-pools shapes. Identify how Exit Watch can use the existing swap dialog and correlate its signed quote with a transaction receipt. Report the exact reuse points and any genuine provider or auth dependency before Part 1. Keep this part read-only. Include the route entry points, pricing sources, exact amount source, and data sources for a receipt.
```

## Part 1 · CoinGecko data, Jupiter quote-only, and the exit engine

```text
Implement Part 1 of docs/EXIT_WATCH_BUILD_PROMPTS.md. Build the typed, server-only data layer and a read-only estimate endpoint such as POST /api/exit-watch/check. Add isolated CoinGecko Pro support for /onchain/simple/networks/solana/token_price/{addresses}, batching the selected mint and the canonical Solana USDC mint, and /onchain/networks/solana/tokens/{mint}/pools. Preserve source links, pool identifiers, and timestamps. Use the repo's existing provider fetch/cache patterns and rate limiting. Document only the empty key in .env.example.

Add a Jupiter Swap V2 /order quote-only path that omits taker and accepts a quote response without a transaction. Reuse transport and result types where appropriate. Keep the existing executable jupiterSwapQuote contract intact. Parse and verify input/output mints, in/out amounts, and provider result states. Use CoinGecko as the benchmark for the exit calculation and reuse the repo's Solana base-unit helpers. Verify decimals from on-chain mint data or the authorized balance source. For linked holdings, derive available quantity from the signed-in wallet on the server. For public checks, accept a bounded server-defined sample ID with an explicit illustrative quantity.

Quote separate 10%, 25%, 50%, 75%, and 100% sizes against canonical Solana USDC. Deduplicate identical base-unit sizes and handle zero- and below-provider-limit sizes. Compute reference USD = actual input token units × CoinGecko token/USD, quoted USD = Jupiter expected USDC × CoinGecko USDC/USD, and shortfall bps = (reference USD − quoted USD) / reference USD × 10,000. Keep signed differences. Use the unrounded shortfall for policy checks. A passing size is the largest tested size at or under tolerance. Keep indicative estimates separate from executable orders. Return status per step, source references, and timestamps. Use bounded concurrency and avoid persistent caching for live quotes. Cover units, duplicated sizes, the threshold boundary, valid partial results, unavailable data, and no route with focused tests. Verify that the API can price a live sample when configured and that the automated tests run without credentials.
```

## Part 2 · Exit curve, wallet scan, and Portfolio entry point

```text
Implement Part 2 of docs/EXIT_WATCH_BUILD_PROMPTS.md with the Part 1 contract. Build /exit-watch using the existing dashboard components and layout. Add an Exit check entry from a Solana holding in Portfolio. Keep URL selection based on mint or server-defined sample ID. Use Run exit check as the primary action. Show a reference value, quoted proceeds, estimated shortfall, tolerance, and the largest tested passing size, then a responsive exit-size chart and exact numbers table. Render the reference and quote sources and last fetched times beside the relevant data. Include usable loading, partial, retry, empty-wallet, and quote-unavailable states. Render quotes above the reference clearly.

Add a wallet scan that covers up to five eligible Solana holdings per run. Fetch only the full-exit estimate for each row, batch CoinGecko price lookups when possible, and use bounded Jupiter calls. Quote the full curve when the trader opens a position. Show individual positions ranked by shortfall, with unpriced or unroutable holdings in clearly labelled states. Omit an aggregate liquidation estimate, since routes can share liquidity. Use wallet raw balances for calculations, while retaining the existing Portfolio display data. Add a no-sign-in demo view with two verified mint presets and clearly labeled sample sizes. Keep existing Portfolio actions functional. Verify that a judge can open the public route, run one sample, understand the chart and table, and open the same feature from an eligible linked holding.
```

## Part 3 · Pre-entry sizing and round-trip estimates

```text
Implement Part 3 of docs/EXIT_WATCH_BUILD_PROMPTS.md. Add a Size a Buy view on /exit-watch using the same quote-only provider. Allow an authenticated user to select a Solana mint and up to three USDC inputs, and provide bounded sample inputs in demo mode. For each input, quote USDC → token, then quote token → USDC for the exact token quantity returned by the first quote. Show expected tokens, estimated exit proceeds, and the round-trip gap in USDC and percent. Label this as two indicative quotes at current market conditions. Surface network fees separately when available and avoid claiming the estimate includes them otherwise. Keep an independent failed row from blanking a successful row and use the same rate-limit and source conventions as the exit curve.

Let a user compare real numeric results for several sizes with a configurable tolerance. Keep this view read-only. Add tests covering base-unit chaining, per-row failures, and positive and negative round-trip gaps. Verify that a trader can compare three tested inputs against their tolerance and trace the values to the two quote legs.
```

## Part 4 · Pool evidence, saved checks, and comparison history

```text
Implement Part 4 of docs/EXIT_WATCH_BUILD_PROMPTS.md. Add a Pool Evidence panel that shows the token's top pools, pool addresses, provider-reported reserves, recent trade activity when available, and source links. Add liquidity add/remove events only for supported DEXes (the CoinGecko docs currently list PumpSwap and Meteora DAMM v2 on Solana). Use event amounts, timestamps and transaction links when the provider verifies them. Show a decline in reported USD reserves as an observation. Use withdrawal wording when a recorded liquidity event verifies it. Keep the evidence panel useful when no event data is available.

Add a user-owned snapshot store through an additive Supabase migration. At the user's request, save the server-computed result with checked time, mint, the benchmark inputs, exact input amounts, quote outcomes, and relevant pool readings. Persist a server-generated or server-validated result. Keep ownership, result integrity, and deduplication on the server. Add a History view for a selected position, with a comparison chart or table over two or more matching checks. Compare the same chain, mint, output denomination, and exact tested input amount. Make different input sizes visible without comparing them as equivalent. Show real changes in quoted proceeds, shortfall and, when available for the same pool, reported reserves. Leave public samples able to run live checks without storing private wallet history. Verify that two saved checks show a verifiable before-and-after comparison, with source and time on each side.
```

## Part 5 · Position-sized liquidity alerts

```text
Implement Part 5 of docs/EXIT_WATCH_BUILD_PROMPTS.md. Add a Watch this size action to a completed Exit Watch check. An authorized user can create, pause, or remove an opt-in rule for one holding, fixed base-unit input amount and maximum shortfall. Reuse the existing authenticated scheduler (app/api/notifications/deliver/route.ts and supabase/SCHEDULER.md) and notification delivery infrastructure. Follow the existing dry-run, event claim and channel preference patterns. Start with one working user-visible channel and use existing channel support where it fits. Include a web link to the matching Exit Watch position.

Requote only due rules in a bounded batch. Check fresh price and quote evidence, compare a fixed position size, and trigger on a valid threshold crossing. Persist the previous valid state, implement deduplication under repeat or parallel jobs, and make re-arming behavior explicit. A failed/stale provider read leaves the previous valid state intact. If the available wallet balance changes below the watch size, show a rule state that the user can fix. Alert evaluation and delivery take no trading actions. Keep the scheduler's existing jobs and dry-run behavior intact. Test crossing, duplicate calls, provider timeout, paused rules, and owned-access behavior with fixtures. Verify that a threshold crossing creates one traceable notice that opens the right position.
```

## Part 6 · Review and sign through Elyra's existing swap flow

```text
Implement Part 6 of docs/EXIT_WATCH_BUILD_PROMPTS.md. Add Review Swap to a valid exit row for the authorized owner. Pass the mint, canonical USDC output, and exact amount through components/assets/SwapDialog.tsx and the existing guarded swap build/sign/submit flow. Preserve all existing acknowledgements, eligibility checks, and wallet protections. Keep sample quantities read-only until the user connects an eligible wallet and checks a real holding. Revalidate available balance and fetch a new wallet-specific quote as part of existing swap review. The indicative analysis quote provides context; the fresh preview describes what the user is approving.

Prepare the handoff for Part 7 by carrying a server-owned, immutable association between the signed-in user's exact Exit Watch selection, the final displayed executable preview, and the submitted result. Use an additive integration so regular swap callers continue to work. Record expected/minimum output and observable fees from the final wallet quote, its timestamp, and the matching input. When context is absent, the ordinary swap must continue through its existing entry point. When a transaction lands, retain its signature for receipt verification. Test cancel, stale quote, changed amount, changed balance, and successful mocked submission. Verify that a user can review the chosen size and sign via the same flow they already use elsewhere in Elyra.
```

## Part 7 · On-chain execution receipt

```text
Implement Part 7 of docs/EXIT_WATCH_BUILD_PROMPTS.md. Build a user-owned Execution Receipt for swaps initiated from Exit Watch. Reuse getTransactionTokenChanges and existing verification patterns under lib/solana/rpc.ts. Verify the submitted signature, success, wallet signer, input mint debit and canonical USDC credit against the linked order. Derive actual token movements from on-chain data. Persist the verified result with a unique signature and handle later confirmation or retries idempotently. Keep pending, rejected, failed, and verified states clear. Keep support to the exact-input Solana swaps you can verify accurately. Handle unsupported transaction shapes explicitly and let the rest of Elyra trade as before.

Show the CoinGecko benchmark at order review time, the final executable quote, and the net USDC received on-chain. Express all three in the same unit. Keep the timestamp and source for each. Break out benchmark-to-quote and quote-to-fill differences using matching input amounts. Show the Solana network fee separately when verified, without double-counting it against the USDC output. Include a Solana explorer link. Keep any old indicative analysis quote labelled and separate. Test pending and failed transactions, a spoofed or unrelated signature, wrong signer/mint, repeated confirmation, a mismatched size, and a verified fill. Verify the USDC shown in the receipt against the linked transaction.
```

## Part 8 · Ship the Trading entry and prepare the judge demo

```text
Implement Part 8 of docs/EXIT_WATCH_BUILD_PROMPTS.md. Review the completed parts end to end using both the public example and a connected test account. Verify provider failure and stale paths, actual route/size differences on two real sample mints, authorization and public request limits, and that credentials stay server-only. Run pnpm typecheck, pnpm lint, and pnpm test. Run pnpm build when the local build inputs are available. Confirm the new migration order and test it locally or in an authorized test environment. Report any checks blocked by existing setup. Verify an anonymous judge can open /exit-watch and get usable live data without installing anything. If a live preview is already authorized, verify its exact URL. Otherwise leave a clear, specific deployment step for the owner.

Add a concise Exit Watch section to README.md. Include the public app or preview link once verified, setup commands and empty environment variable names, How CoinGecko API is used, How Solana is used, two to four real screenshots or GIFs, and What's new since December 1 with links to the actual feature commits when available. Explain the public sample and how to try the wallet flow without sending money. Verify attribution on the relevant screens. Describe only features that are completed and demonstrable. Prepare a demo outline under three minutes. Open the wallet scan or public example, show the exit curve, compare a real saved snapshot, then show a verified execution receipt. If a funded demo wallet is available, the owner can manually sign a small swap in the existing UI. Report any remaining footage, hosting or eligibility item explicitly. Verify the submission materials against the deployed behavior so a judge can reproduce the main flow from the README.
```

## Part 9 · Optional tokenized Nasdaq example

```text
Implement Part 9 of docs/EXIT_WATCH_BUILD_PROMPTS.md only after the main Trading entry runs end to end. Add one tokenized Nasdaq equity as a second example for the existing Exit Watch workflow. Resolve the exact Solana mint and share multiplier from existing Elyra issuer data or verified provider documentation. Use the token's CoinGecko on-chain price as the exit benchmark. If you show the underlying share price, label its source, timestamp, and market session and present it as a separate reference. Prefer a live quotable example. Respect the existing issuer eligibility and signing routes if trade review is available. Add no new trading path. Verify that the same UI gives a useful position-sized estimate for a verified tokenized share as well as a long-tail crypto holding.
```

## Official references

- [Trading track requirements and submission rules](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data)
- [Long Tail Builder Kit and submission deadline](https://faint-thicket-5vqq.here.now/)
- [CoinGecko on-chain prices by token address](https://docs.coingecko.com/reference/onchain-simple-price), [endpoint index](https://docs.coingecko.com/reference/endpoint-overview), and [pool liquidity events](https://docs.coingecko.com/reference/pool-liquidity-events-contract-address)
- [Jupiter Swap V2 Order API](https://developers.jup.ag/docs/api-reference/swap/order)
- [Solana transaction RPC](https://solana.com/developers/docs/rpc/http/gettransaction)
