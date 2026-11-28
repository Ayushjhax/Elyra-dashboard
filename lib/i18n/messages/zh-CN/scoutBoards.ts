import type { Messages } from "../../translate";

/* Simplified Chinese — Scout's Poly scan and Poly baskets tabs (components/scout/PolyScanTab.tsx, PolyBasketsTab.tsx). "Basket" is 组合, as in scout.ts. */

export const scoutBoards: Messages = {
  /* Poly scan */
  "30-day leaderboard":
    "30 天排行榜",
  "updated {when}":
    "更新于{when}",
  "Top wallets":
    "头部钱包",
  "1 wallet for":
    "1 个钱包支持",
  "{count} wallets for":
    "{count} 个钱包支持",
  "{count} against":
    "{count} 个反向",
  "{value} held":
    "持有 {value}",
  "Entry ≈{price}":
    "入场约 {price}",
  "Now {price}":
    "现价 {price}",
  "Entry is the top wallets' average price, weighted by what each holds.":
    "入场价是这些头部钱包的平均买入价，按各自持仓价值加权。",
  "{change} points today":
    "今日 {change} 个点",
  "{volume} traded today":
    "今日成交 {volume}",
  "The book":
    "订单簿",
  "{count} outcomes":
    "{count} 个结果",
  "Asks sum to {price}":
    "卖价合计 {price}",
  "Bids sum to {price}":
    "买价合计 {price}",
  "Add {outcome} to the basket: {question}":
    "将「{outcome}」加入组合：{question}",
  "Swap to {outcome} in the basket: {question}":
    "在组合中换为「{outcome}」：{question}",
  "Swap in":
    "换入",
  "Review basket":
    "查看组合",
  "1 outcome in your paper basket. Add at least one more.":
    "模拟组合中有 1 个结果，请至少再添加一个。",
  "{count} outcomes in your paper basket.":
    "模拟组合中有 {count} 个结果。",
  "{count} outcomes in your paper basket, the most it holds.":
    "模拟组合中有 {count} 个结果，已达上限。",

  /* Poly baskets */
  "Your paper baskets":
    "你的模拟组合",
  "Choose outcomes in Poly scan to build your first paper basket.":
    "在 Poly 扫描中选择结果，创建你的第一个模拟组合。",
  "Outcomes in the basket":
    "组合中的结果",
  "Remove {outcome} from the basket: {question}":
    "将「{outcome}」移出组合：{question}",
  "Add outcomes in Poly scan":
    "在 Poly 扫描中添加结果",
  "A basket holds at least {count} outcomes. Add another in Poly scan.":
    "一个组合至少包含 {count} 个结果。请在 Poly 扫描中再添加一个。",
  "A basket holds at most {count} outcomes.":
    "一个组合最多包含 {count} 个结果。",
  "Stake between {min} and {max} of paper money.":
    "模拟金额须在 {min} 至 {max} 之间。",
  "You keep {count} baskets, the most there can be. Delete one to make another.":
    "你已有 {count} 个组合，已达上限。请删除一个后再创建。",
  "Making the basket":
    "正在创建组合",
  "{name} is made, on paper.":
    "已创建模拟组合「{name}」。",
  "New basket":
    "新组合",
  "Cost":
    "成本",
  "Worth at the bids":
    "按买价估值",
  "Change since made":
    "创建以来涨跌",
  "{settled} of {legs} outcomes settled":
    "{legs} 个结果中已结算 {settled} 个",
  "A book did not answer, so the total is not shown.":
    "有订单簿未响应，因此不显示总值。",
  "Paper only: Elyra places no Polymarket orders. Values use the bids available to sell into, so thin liquidity can put the value below the midpoint.":
    "仅限模拟：Elyra 不在 Polymarket 下单。现值按可卖出的买单计算，因此流动性不足时可能低于中间价。",
};
