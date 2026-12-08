import type { Messages } from "../../translate";

/* Simplified Chinese — where a price came from: CoinGecko as the price of
   record, Pyth and the stand-ins behind it (lib/market/prices.ts), named on
   the chart, the watchlist, Signals and the holdings table. */

export const prices: Messages = {
  "Connecting to prices":
    "正在连接价格源",
  "Prices unavailable":
    "价格不可用",
  "Showing the last price returned.":
    "显示的是最近一次返回的价格。",
  "Prices are unavailable.":
    "价格暂不可用。",
  "{symbol} has a live price, but TradingView has no matching market, so there is no chart to show. The live price above is unaffected.":
    "{symbol} 有实时价格，但 TradingView 没有对应的市场，因此无法显示图表。上方的实时价格不受影响。",
  " · Pyth EMA":
    " · Pyth EMA",
  " · CoinGecko 24h range":
    " · CoinGecko 24 小时区间",
  "Live prices from":
    "实时价格来自",
  "Add a market to follow its live price here.":
    "添加一个市场，即可在这里跟踪其实时价格。",
  "Check the price connection, then retry.":
    "请检查价格源连接后重试。",
  "Priced by {source}, {time}":
    "价格来自 {source}，{time}",
  "Priced by {source}":
    "价格来自 {source}",
};
