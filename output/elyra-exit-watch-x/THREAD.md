# Exit Watch X thread

Attach [the Exit Watch image](Elyra-Exit-Watch-CoinGecko.png) to the first post. Posts 2–7 are text replies. The blocks below are ready to paste.

## 1. Opening post

```text
If you sold your whole position right now, how much USDC would you get?

We built Exit Watch to check five exit sizes. It compares Jupiter quotes with CoinGecko prices and shows the biggest size inside your tolerance. 🧵
```

**Image alt text**

Elyra Exit Watch graphic showing five Jupiter USDC quotes for a 2.5 million GOAT sample. At a 100 basis point tolerance, 25% is the largest passing size. Selling the full sample was quoted at 168.9 basis points below the benchmark. The official CoinGecko logo credits the price data.

## 2. How the check works

```text
Exit Watch asks Jupiter for quotes at 10%, 25%, 50%, 75% and 100% of the position. It values both the token and USDC using CoinGecko prices, then plots the shortfall against your limit.

Price data by @coingecko → https://www.coingecko.com/en/api
```

## 3. A real quote for a sample position

```text
In the GOAT demo, CoinGecko valued the full sample at $25,908.45. Jupiter quoted 25,476.57 USDC, worth $25,470.86 at CoinGecko’s USDC price.

That’s 168.9 bps short. At a 100 bps (1%) tolerance, 25% was the largest size that passed.
```

## 4. Before you enter

```text
Before buying, run Size a buy. It quotes USDC into the token, then quotes those tokens back to USDC. Compare the estimated round-trip cost at different sizes.

Pool evidence shows reported reserves, volume and recent trading activity.
```

## 5. Monitor your own holdings

```text
Connect your Solana wallet to check a holding you actually own. Save checks to compare them over time, or watch a specific size for an alert if its quote crosses your tolerance or loses its route.
```

## 6. Review a sale and verify the result

```text
If you decide to sell, Elyra builds and simulates a fresh order for your wallet to sign. Once verified on-chain, the receipt puts the CoinGecko benchmark, Jupiter quote and actual USDC received side by side, with fees shown separately.
```

## 7. Try the demo

```text
Try it without signing in. Open Demo, pick WIF, GOAT or NVDAX (a tokenized NVIDIA share), and run an exit check.

https://try.getelyra.xyz/exit-watch
```

## Source notes

The GOAT data is a captured 8 December 2026 quote for an illustrative position. The chart is the original Exit Watch interface. CoinGecko is credited as the benchmark price source and Jupiter as the quote source. [CoinGecko Brand Kit](https://brand.coingecko.com/resources/brand-kit) · [Attribution Guide](https://brand.coingecko.com/resources/attribution-guide)
