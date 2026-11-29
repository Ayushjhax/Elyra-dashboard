import type { PricedPortfolio } from "@/lib/invest/types";
import { onSolanaWallet } from "@/lib/portfolio/chain";
import type { PortfolioSnapshot } from "@/lib/portfolio/types";

/* ---------------------------------------------------------------------------
   What the wallet holds of each Intelligent Portfolio holding — the website's
   list and page, and the Telegram bot, read it from here, so a holding is
   matched one way everywhere. Pure.
--------------------------------------------------------------------------- */

/**
 * The wallet's balance of every catalog holding, by allowlist symbol.
 *
 * Matched by MINT, never by symbol: a token named "NVDAon" costs pennies to
 * mint and airdrop, and only the mint says which one is real. Unverified
 * holdings are skipped for the same reason the portfolio total skips them.
 * Null when the wallet has not been read, which is different from empty.
 */
export function walletUnits(
  snapshot: PortfolioSnapshot | null,
  portfolios: readonly PricedPortfolio[],
): Record<string, number> | null {
  if (snapshot === null) return null;
  const symbolByMint = new Map<string, string>();
  for (const portfolio of portfolios) {
    for (const holding of portfolio.holdings) symbolByMint.set(holding.mint, holding.symbol);
  }
  const units: Record<string, number> = {};
  for (const holding of snapshot.spot) {
    if (!onSolanaWallet(holding) || !holding.verified || holding.address === null) continue;
    const symbol = symbolByMint.get(holding.address);
    if (symbol !== undefined) units[symbol] = (units[symbol] ?? 0) + holding.quantity;
  }
  return units;
}
