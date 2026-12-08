import type { Messages } from "../../translate";

/* Simplified Chinese — Exit Watch: the exit check, its curve and table, the wallet scan, the demo and Size a buy (app/exit-watch, components/exitWatch). */

export const exitWatch: Messages = {
  /* The page */
  "Exit Watch":
    "Exit Watch 退出监测",
  "What it would cost to sell a Solana position into USDC now, at every size: Jupiter's quotes held to CoinGecko's price.":
    "现在把一个 Solana 仓位卖成 USDC 要付出多少，逐个规模测算：以 CoinGecko 价格衡量 Jupiter 的报价。",
  "What leaving would cost, at every size":
    "每个规模的退出成本",
  "What would it cost to leave? Exit Watch asks Jupiter what it would pay in USDC at every size and holds each quote to CoinGecko's price.":
    "退出要付出多少？Exit Watch 向 Jupiter 询问每个规模能换得多少 USDC，并以 CoinGecko 价格衡量每一个报价。",
  "All samples":
    "全部示例",
  "Back to the wallet scan":
    "返回钱包扫描",
  "Exit check for {symbol}":
    "{symbol} 退出检查",

  /* The demo */
  "See what leaving a position would cost, without signing in. Each sample is a fixed, illustrative quantity of a verified token; the prices and quotes are live.":
    "无需登录即可查看退出一个仓位的成本。每个示例都是已验证代币的固定示意数量；价格和报价均为实时数据。",
  "Open the {symbol} sample":
    "打开 {symbol} 示例",
  "{amount} {unit}":
    "{amount} {unit}",
  "An illustrative quantity, not anyone's holding. The prices and quotes behind it are live.":
    "示意数量，并非任何人的持仓。其背后的价格和报价均为实时数据。",
  "Sample size":
    "示例数量",
  "The samples are fixed so this page can't be used to quote any token at any size.":
    "示例是固定的，因此本页不能用来为任意代币、任意规模询价。",

  /* The check */
  "Sign in to run":
    "登录后运行",
  "Run exit check":
    "运行退出检查",
  "Run again":
    "再次运行",
  "Asking Jupiter for a quote at each size":
    "正在向 Jupiter 询问每个规模的报价",
  "Run again to judge these quotes at the new tolerance.":
    "请再次运行，以新的容忍度评判这些报价。",
  "Live quotes, nothing to sign":
    "实时报价，无需签名",
  "Shortfall by exit size":
    "各退出规模的缺口",
  "Every tested size":
    "每个测试规模",
  "Checked {seconds}s ago":
    "{seconds} 秒前检查",
  "Checked {minutes} min ago. Quotes move: run it again before acting.":
    "{minutes} 分钟前检查。报价会变动：操作前请再次运行。",
  "{amount} {unit} (sample size)":
    "{amount} {unit}（示例数量）",
  "{amount} {unit} to sell":
    "待卖出 {amount} {unit}",
  "{reserve} SOL is kept back for network fees and the USDC account.":
    "保留 {reserve} SOL 用于网络费用和 USDC 账户。",
  "One swap can spend {amount} of the {held} held.":
    "持有 {held}，单笔兑换可动用 {amount}。",
  "balance":
    "余额",
  "Tolerance":
    "容忍度",
  "The most you would give up against CoinGecko's price to leave, in basis points. 100 bps is 1%.":
    "为退出而愿意相对 CoinGecko 价格让出的上限，以基点计。100 bps 即 1%。",
  "bps":
    "bps",
  "Common tolerances":
    "常用容忍度",
  "Use 0 to 10,000 basis points, with at most four decimal places.":
    "请输入 0 到 10,000 基点，最多四位小数。",
  "An exit check asks Jupiter what it would pay in USDC for 10%, 25%, 50%, 75% and all of this position, and compares each quote with CoinGecko's price for the same tokens.":
    "退出检查会向 Jupiter 询问卖出该仓位 10%、25%、50%、75% 和全部时能换得多少 USDC，并将每个报价与 CoinGecko 对同样代币的价格比较。",
  "Sign in to check a holding in your own wallet. The samples work without signing in.":
    "登录后可检查你自己钱包中的持仓。示例无需登录即可使用。",
  "This is a sample: the quantity is illustrative, the market behind it is live.":
    "这是示例：数量为示意，背后的市场是实时的。",
  "It reads your wallet's balance and asks for quotes only. Nothing is signed or sent.":
    "它只读取你的钱包余额并询价，不签名也不发送任何交易。",
  "Nothing could be quoted or priced this time. Jupiter or CoinGecko may be busy.":
    "本次没有任何规模获得报价或价格。Jupiter 或 CoinGecko 可能正忙。",
  "One size couldn't be quoted. The rest stand on their own.":
    "有一个规模未能获得报价，其余结果各自有效。",
  "{count} sizes couldn't be quoted. The rest stand on their own.":
    "有 {count} 个规模未能获得报价，其余结果各自有效。",
  "CoinGecko's price is older than {limit} minutes, so no size is judged against it.":
    "CoinGecko 的价格已超过 {limit} 分钟，因此不以它评判任何规模。",
  "CoinGecko's price is {minutes} min old, older than {limit} minutes, so no size is judged against it.":
    "CoinGecko 的价格已是 {minutes} 分钟前，超过 {limit} 分钟，因此不以它评判任何规模。",
  "CoinGecko couldn't be read, so the quotes are shown without a shortfall.":
    "无法读取 CoinGecko，因此报价不附缺口显示。",
  "CoinGecko has no price for this token, so the quotes are shown without a shortfall.":
    "CoinGecko 没有该代币的价格，因此报价不附缺口显示。",

  /* The summary */
  "Full exit":
    "全部退出",
  "At {share}":
    "按 {share}",
  "Jupiter couldn't quote the whole position, so these figures are for the largest size it did quote.":
    "Jupiter 无法为整个仓位报价，因此这些数字对应它报出的最大规模。",
  "CoinGecko's price for these tokens, times the amount sold. The benchmark each quote is held to.":
    "CoinGecko 对这些代币的价格乘以卖出数量，即衡量每个报价的基准。",
  "No CoinGecko price":
    "无 CoinGecko 价格",
  "Quoted proceeds":
    "报价所得",
  "What Jupiter's quote-only order says it would deliver in USDC, its fee already taken. An estimate: an order is built fresh when you swap.":
    "Jupiter 仅报价订单显示可交付的 USDC，已扣除其费用。这是估算：兑换时会重新生成订单。",
  "quote":
    "报价",
  "≈ {value} at CoinGecko's USDC price":
    "按 CoinGecko 的 USDC 价格约合 {value}",
  "No quote":
    "无报价",
  "Estimated shortfall":
    "估算缺口",
  "How far the quote falls below the reference, in basis points of the reference. Negative means the quote is above it.":
    "报价低于参考价值的幅度，以参考价值的基点计。负数表示报价高于参考价值。",
  "Largest passing size":
    "通过的最大规模",
  "The largest tested share of the position whose shortfall is at or under your tolerance of {value} bps.":
    "缺口不超过你 {value} bps 容忍度的最大测试仓位比例。",
  "{amount} {unit} at {value} bps":
    "{amount} {unit}，缺口 {value} bps",
  "Tolerance {value} bps":
    "容忍度 {value} bps",
  "No reference to compare with":
    "没有可比较的参考价格",
  "Quote above reference by {value} bps":
    "报价高于参考价值 {value} bps",
  "{value} more than CoinGecko's value.":
    "比 CoinGecko 价值多 {value}。",
  "CoinGecko's price can lag the market; this is not a guaranteed gain.":
    "CoinGecko 的价格可能滞后于市场；这并非确定的收益。",
  "Within tolerance":
    "在容忍度内",
  "Over tolerance":
    "超出容忍度",
  "{value} below CoinGecko's value":
    "比 CoinGecko 价值少 {value}",
  "No route at this size":
    "该规模无路由",
  "Below Jupiter's minimum":
    "低于 Jupiter 的最小规模",
  "Too small to sell":
    "数量太小，无法卖出",
  "Jupiter is rate-limiting; try again":
    "Jupiter 正在限流，请重试",
  "Quote failed; try again":
    "报价失败，请重试",
  "Not judged: CoinGecko's price is too old.":
    "未评判：CoinGecko 的价格过旧。",
  "Not judged: CoinGecko has no price.":
    "未评判：CoinGecko 没有价格。",
  "No size could be quoted.":
    "没有任何规模获得报价。",
  "No tested size is within tolerance, not even 10%.":
    "没有任何测试规模在容忍度内，10% 也不行。",

  /* Sources */
  "no price":
    "无价格",
  "USDC":
    "USDC",
  "quote-only orders, no wallet named":
    "仅报价订单，未指定钱包",
  "wallet balance, in base units":
    "钱包余额，以最小单位计",
  "Price data by CoinGecko":
    "价格数据来自 CoinGecko",
  "Attribution guide":
    "署名指南",
  "An indicative estimate, not an order. A swap is quoted again, for your wallet, when you make it.":
    "这是参考性估算，并非订单。实际兑换时会为你的钱包重新报价。",
  "aggregated price":
    "聚合价格",
  "on-chain price":
    "链上价格",

  /* The curve */
  "No size has both a quote and a CoinGecko price, so there is no curve to draw.":
    "没有任何规模同时具备报价和 CoinGecko 价格，因此无法绘制曲线。",
  "{value} bps above the reference":
    "高于参考价值 {value} bps",
  "{value} bps shortfall":
    "缺口 {value} bps",
  "Estimated shortfall by share of the position, against a tolerance of {value} bps. {summary}":
    "按仓位比例的估算缺口，容忍度为 {value} bps。{summary}",
  "{share} · {amount} {unit}":
    "{share} · {amount} {unit}",
  "Below this line, the quote is above the reference":
    "此线以下，报价高于参考价值",
  "Largest passing":
    "通过的最大规模",
  "Too small":
    "太小",
  "Below minimum":
    "低于最小值",
  "No route":
    "无路由",
  "Rate-limited":
    "被限流",
  "Quote failed":
    "报价失败",
  "No price":
    "无价格",

  /* The table */
  "Tokens sold":
    "卖出数量",
  "Reference value":
    "参考价值",
  "Quote (USDC)":
    "报价（USDC）",
  "Difference":
    "差额",
  "Shortfall":
    "缺口",
  "Exit check, every tested size":
    "退出检查，每个测试规模",
  "CoinGecko has no usable price for this token, so the quote cannot be compared with a reference.":
    "CoinGecko 没有该代币的可用价格，因此报价无法与参考价值比较。",
  "No reference":
    "无参考",
  "Jupiter's quote is worth {pct}% more than CoinGecko's value for these tokens.":
    "Jupiter 的报价比 CoinGecko 对这些代币的价值高 {pct}%。",
  "{pct}% below CoinGecko's value. Tolerance {value} bps.":
    "比 CoinGecko 价值低 {pct}%。容忍度 {value} bps。",
  "+{value} bps":
    "+{value} bps",
  "{value} USDC, exactly as quoted":
    "{value} USDC，与报价完全一致",

  /* The wallet scan */
  "Sign in to scan your wallet":
    "登录后扫描你的钱包",
  "Exit Watch quotes a full exit for up to five of your Solana holdings and ranks them by what leaving would cost. The demo works without signing in.":
    "Exit Watch 为你最多五个 Solana 持仓询问全部退出的报价，并按退出成本排序。演示无需登录即可使用。",
  "Scanning…":
    "正在扫描…",
  "Scan wallet":
    "扫描钱包",
  "Scan again":
    "再次扫描",
  "Reading balances, then one full-exit quote per holding":
    "正在读取余额，然后为每个持仓询问一次全部退出报价",
  "Up to five holdings per scan, at a tolerance of {value} bps":
    "每次扫描最多五个持仓，容忍度 {value} bps",
  "A scan reads your wallet's balances and asks Jupiter what it would pay in USDC for each whole holding. Quotes only: nothing is signed or sent.":
    "扫描会读取你的钱包余额，并向 Jupiter 询问每个完整持仓能换得多少 USDC。仅询价：不签名也不发送任何交易。",
  "Nothing here to exit":
    "没有可退出的仓位",
  "This wallet holds no SOL above the fee reserve and no token besides USDC. Try a sample in the demo.":
    "该钱包除费用预留外没有 SOL，除 USDC 外也没有其他代币。可以在演示中试试示例。",
  "CoinGecko couldn't be read, so no holding has a shortfall this time.":
    "无法读取 CoinGecko，因此本次没有持仓显示缺口。",
  "{count} of {total} quotes couldn't be asked. The other rows stand on their own.":
    "{total} 个报价中有 {count} 个未能询问。其余各行结果各自有效。",
  "Some figures are missing this time. The rows say which.":
    "本次缺少部分数据，各行会注明是哪些。",
  "Holdings by exit cost, worst first":
    "按退出成本排序的持仓，最差的在前",
  "Each row is its own exit. Routes share liquidity, so the rows are not added up.":
    "每一行都是一次独立的退出。路由共享流动性，因此各行不相加。",
  "One more holding, not quoted in this scan":
    "还有一个持仓，本次扫描未询价",
  "{count} more holdings, not quoted in this scan":
    "还有 {count} 个持仓，本次扫描未询价",
  "wallet balances, in base units":
    "钱包余额，以最小单位计",
  "prices, read in one batch":
    "价格，一次批量读取",
  "one quote-only order per holding":
    "每个持仓一个仅报价订单",
  "CoinGecko price too old":
    "CoinGecko 价格过旧",
  "No route for the whole holding":
    "整个持仓无路由",
  "Quote unavailable":
    "报价不可用",
  "Jupiter quoted it, but CoinGecko's price is more than 15 minutes old, so the gap is not judged.":
    "Jupiter 已报价，但 CoinGecko 的价格已超过 15 分钟，因此不评判差距。",
  "Jupiter quoted it, but CoinGecko has no price for it, so there is nothing to measure the quote against.":
    "Jupiter 已报价，但 CoinGecko 没有它的价格，因此没有衡量报价的基准。",
  "Jupiter found no route to USDC for the whole holding. Open it to see whether smaller sizes route.":
    "Jupiter 找不到将整个持仓换成 USDC 的路由。打开它，查看较小规模能否路由。",
  "The quote couldn't be asked this time (a rate limit or an outage). Scan again in a minute.":
    "本次未能询价（限流或服务中断）。请一分钟后再次扫描。",
  "Open the exit check for {name}":
    "打开 {name} 的退出检查",
  "native":
    "原生",
  "Unverified · named by its address":
    "未验证 · 以地址标识",
  "full exit":
    "全部退出",

  /* Failures */
  "Too many checks right now":
    "当前检查过于频繁",
  "Exit Watch limits how often it asks Jupiter. Wait a minute, then run it again.":
    "Exit Watch 会限制向 Jupiter 询价的频率。请等一分钟后再次运行。",
  "Sign in to check your holdings":
    "登录后检查你的持仓",
  "Your own positions are read from your signed-in wallet. The samples work without signing in.":
    "你自己的仓位从已登录的钱包读取。示例无需登录即可使用。",
  "No Solana wallet on this account":
    "该账户没有 Solana 钱包",
  "Exit Watch reads a Solana wallet. Link one, then try again.":
    "Exit Watch 需要读取一个 Solana 钱包。请关联一个后重试。",
  "This wallet doesn't hold that token":
    "该钱包未持有这个代币",
  "The balance may have changed since the list was read. Scan your wallet again.":
    "读取列表后余额可能已变化。请再次扫描你的钱包。",
  "This is already USDC":
    "这已经是 USDC",
  "Exit Watch measures the cost of selling into USDC, so there is nothing to check.":
    "Exit Watch 衡量的是卖成 USDC 的成本，因此无需检查。",
  "That isn't a Solana token address":
    "这不是 Solana 代币地址",
  "Open a holding from your wallet scan or Portfolio instead.":
    "请改从钱包扫描或投资组合中打开一个持仓。",
  "There is no sample by that name":
    "没有这个名称的示例",
  "Pick one of the samples below.":
    "请从下方选择一个示例。",
  "Check the tolerance":
    "请检查容忍度",
  "Solana isn't configured here":
    "此处未配置 Solana",
  "This deployment cannot read the chain, so it cannot size a position.":
    "该部署无法读取链上数据，因此无法确定仓位规模。",
  "The Solana network couldn't be read":
    "无法读取 Solana 网络",
  "Nothing was quoted. Try again in a moment.":
    "没有获得任何报价。请稍后重试。",
  "Exit Watch couldn't be reached":
    "无法连接 Exit Watch",
  "Check your connection, then try again.":
    "请检查网络连接后重试。",
  "The check couldn't be completed":
    "检查未能完成",
  "Not on Elyra's or Jupiter's verified lists, so it is named by its address. Check the mint before acting on it.":
    "不在 Elyra 或 Jupiter 的验证列表中，因此以地址标识。操作前请核对铸币地址。",

  /* Size a buy: a round trip at a few USDC sizes (components/exitWatch/SizeBuy.tsx) */
  "Size a buy of {unit}: the cost of a round trip":
    "测算买入 {unit}：一次往返的成本",
  "Size a buy":
    "买入规模测算",
  "Any token":
    "任意代币",
  "Samples":
    "示例",
  "What would a round trip cost? For each size, Jupiter quotes USDC into the token, then the token back into USDC for exactly what the first quote returned.":
    "一次往返要付出多少？对每个规模，Jupiter 先报价用 USDC 买入代币，再按第一笔报价返回的确切数量报价把代币卖回 USDC。",
  "What to size":
    "测算对象",
  "The most a round trip may cost, in basis points of the USDC put in. 100 bps is 1%.":
    "一次往返可接受的最高成本，以投入 USDC 的基点计。100 bps 即 1%。",
  "Changing it re-judges these quotes; it doesn't ask Jupiter again.":
    "修改后会重新评判这些报价，不会再次询问 Jupiter。",
  "Quoting…":
    "报价中…",
  "Sign in to size":
    "登录后测算",
  "Size this buy":
    "测算这笔买入",
  "Asking Jupiter for two quotes at each size":
    "正在向 Jupiter 询问每个规模的两笔报价",
  "The form has changed since these quotes. Run it to quote what's typed.":
    "表单在这些报价之后已更改。运行以按当前输入报价。",
  "Two indicative quotes per size, nothing to sign":
    "每个规模两笔参考报价，无需签名",
  "Sample token":
    "示例代币",
  "{sizes} USDC":
    "{sizes} USDC",
  "Fixed sizes, so the demo can't be used to quote any token at any size. The quotes behind them are live.":
    "规模是固定的，因此演示不能用来为任意代币、任意规模询价。其背后的报价均为实时数据。",
  "Sample sizes":
    "示例规模",
  "At least 1 USDC.":
    "至少 1 USDC。",
  "At most 1,000,000 USDC.":
    "最多 1,000,000 USDC。",
  "USDC has six decimal places.":
    "USDC 最多六位小数。",
  "Type a number, such as 2500.":
    "请输入数字，例如 2500。",
  "Other: paste a mint":
    "其他：粘贴铸币地址",
  "Solana mint address":
    "Solana 铸币地址",
  "That isn't a Solana token address.":
    "这不是 Solana 代币地址。",
  "Any Solana mint. One off Elyra's and Jupiter's verified lists is named by its address.":
    "任意 Solana 铸币地址。不在 Elyra 和 Jupiter 验证列表中的代币以地址标识。",
  "Sizes in USDC, up to {count}":
    "规模（USDC），最多 {count} 个",
  "Size {number} in USDC":
    "规模 {number}（USDC）",
  "Optional":
    "可选",
  "Size {number}: {problem}":
    "规模 {number}：{problem}",
  "Type at least one size.":
    "请至少输入一个规模。",
  "Sign in to size a buy of any token. The samples work without signing in.":
    "登录后可测算任意代币的买入。示例无需登录即可使用。",
  "The gap between the USDC that goes in and the USDC that comes back is what buying and leaving again would cost now: both sides of the market, at one moment.":
    "投入的 USDC 与换回的 USDC 之间的差额，就是现在买入再退出的成本：同一时刻市场的买卖两边。",
  "Two indicative quotes per size, at current market conditions. Nothing is signed, sent or stored.":
    "每个规模两笔参考报价，基于当前市场状况。不会签名、发送或存储任何内容。",
  "Buying {unit} with USDC":
    "用 USDC 买入 {unit}",
  "Two indicative quotes per size, at current market conditions.":
    "每个规模两笔参考报价，基于当前市场状况。",
  "Nothing could be quoted this time. Jupiter may be busy.":
    "这次没有任何报价。Jupiter 可能正忙。",
  "One size couldn't be quoted both ways. The others stand on their own.":
    "有一个规模未能完成双向报价。其他规模各自独立有效。",
  "{count} sizes couldn't be quoted both ways. The others stand on their own.":
    "有 {count} 个规模未能完成双向报价。其他规模各自独立有效。",
  "CoinGecko's price is older than {limit} minutes, so the split between the legs uses an old price. The gap itself needs no price.":
    "CoinGecko 价格已超过 {limit} 分钟，因此两笔之间的拆分使用的是旧价格。差额本身不需要价格。",
  "CoinGecko's price is {minutes} min old, so the split between the legs uses an old price. The gap itself needs no price.":
    "CoinGecko 价格已有 {minutes} 分钟，因此两笔之间的拆分使用的是旧价格。差额本身不需要价格。",
  "CoinGecko couldn't be read, so the gap isn't split between the legs. The gap itself needs no price.":
    "无法读取 CoinGecko，因此差额未在两笔之间拆分。差额本身不需要价格。",
  "CoinGecko has no price for this token, so the gap isn't split between the legs. The gap itself needs no price.":
    "CoinGecko 没有该代币的价格，因此差额未在两笔之间拆分。差额本身不需要价格。",
  "Not asked":
    "未询价",
  "Quoted":
    "已报价",
  "Round trip by size":
    "按规模的往返",
  "Round trip by size, judged at a tolerance of {value} bps":
    "按规模的往返，以 {value} bps 的容忍度评判",
  "Figure":
    "数值",
  "USDC in":
    "投入 USDC",
  "{amount} USDC in":
    "投入 {amount} USDC",
  "Expected {unit}":
    "预计获得 {unit}",
  "Exit proceeds (USDC)":
    "退出所得（USDC）",
  "Round-trip gap (USDC)":
    "往返差额（USDC）",
  "Round-trip gap (%)":
    "往返差额（%）",
  "{value} bps of the USDC put in":
    "投入 USDC 的 {value} bps",
  "Against tolerance":
    "对照容忍度",
  "A negative gap means selling back returned more than the buy cost. Two quotes a moment apart can cross; it is not a guaranteed gain.":
    "差额为负表示卖回所得多于买入成本。相隔片刻的两笔报价可能交叉；这并非确定的收益。",
  "Within":
    "在内",
  "Over":
    "超出",
  "Trace each size to its two quotes":
    "将每个规模追溯到它的两笔报价",
  "Show both legs":
    "显示两笔",
  "Hide":
    "隐藏",
  "Leg {number} · Buy, {from} → {to}":
    "第 {number} 笔 · 买入，{from} → {to}",
  "Leg {number} · Sell back, {from} → {to}":
    "第 {number} 笔 · 卖回，{from} → {to}",
  "Not asked: the buy returned nothing to sell.":
    "未询价：买入没有返回可卖出的数量。",
  "{amount} base units":
    "{amount} 最小单位",
  "Exactly what leg 1 returned":
    "正是第 1 笔返回的数量",
  "Not named":
    "未注明",
  "router {name}":
    "路由器 {name}",
  "Jupiter fee":
    "Jupiter 费用",
  "{value} bps, already in the quote":
    "{value} bps，已含在报价中",
  "Not stated":
    "未说明",
  "Price impact":
    "价格影响",
  "{value}%, Jupiter's estimate":
    "{value}%，Jupiter 的估算",
  "Network fees":
    "网络费用",
  "{amount} SOL, paid by {payer}; not in the gap":
    "{amount} SOL，由 {payer} 支付；不计入差额",
  "{amount} SOL, not in the gap":
    "{amount} SOL，不计入差额",
  "Not stated for a quote with no wallet":
    "未指定钱包的报价不说明此项",
  "Answer":
    "回复",
  "quote {id}":
    "报价 {id}",
  "No gap: this size wasn't quoted both ways. The other sizes are unaffected.":
    "无差额：该规模未完成双向报价。其他规模不受影响。",
  "{input} USDC in − {proceeds} USDC back = {gap} USDC":
    "投入 {input} USDC − 换回 {proceeds} USDC = {gap} USDC",
  "Selling back returned {value} bps more than the buy cost.":
    "卖回所得比买入成本多 {value} bps。",
  "{bps} bps, {pct}% of the USDC put in.":
    "{bps} bps，即投入 USDC 的 {pct}%。",
  "Against CoinGecko's prices, each leg gave up (negative: it beat the price):":
    "相对 CoinGecko 价格，每一笔让出的部分（为负表示优于该价格）：",
  "Buy leg":
    "买入一笔",
  "{usd} · {bps} bps":
    "{usd} · {bps} bps",
  "Sell leg":
    "卖出一笔",
  "Solana network fees are not in the gap. Where Jupiter stated them for a quote, they are listed under that leg.":
    "Solana 网络费用不计入差额。Jupiter 为某笔报价说明了费用时，会列在该笔下方。",
  "Solana network fees are not included. Jupiter states them only for an order built for a wallet, and these quotes name none. Jupiter's own fee is already inside each quote.":
    "不包含 Solana 网络费用。Jupiter 只为针对某个钱包生成的订单说明这些费用，而这些报价未指定钱包。Jupiter 自己的费用已含在每笔报价中。",
  "two quote-only orders per size, no wallet named":
    "每个规模两笔仅报价订单，未指定钱包",
  "Two indicative quotes at current market conditions, not an order. A swap is quoted again, for your wallet, when you make it.":
    "基于当前市场状况的两笔参考报价，并非订单。实际兑换时会为你的钱包重新报价。",


  /* Pool evidence */
  "Pool evidence":
    "资金池证据",
  "The token's top pools as CoinGecko ranks them, with the reserves and trading CoinGecko reports for each. Reserves move with price as well as with deposits and withdrawals.":
    "按 CoinGecko 排名列出该代币的主要资金池，以及 CoinGecko 为每个池报告的储备和交易。储备会随价格变动，也会随存入和提取变动。",
  "top pools":
    "主要资金池",
  "CoinGecko's pools couldn't be read this time, so there is no pool evidence for this check. The quotes above stand on their own.":
    "这次未能读取 CoinGecko 的资金池数据，因此本次检查没有资金池证据。上方的报价依然独立成立。",
  "CoinGecko lists no pools for this token on Solana.":
    "CoinGecko 未列出该代币在 Solana 上的任何资金池。",
  "Show the top {count} only":
    "只显示前 {count} 个",
  "Show all {count} pools":
    "显示全部 {count} 个资金池",
  "CoinGecko records liquidity adds and removes only for PumpSwap and Meteora DAMM v2 pools on Solana. None of this token's top pools is on either, so the evidence here is each pool's reported reserves and trading.":
    "CoinGecko 只记录 Solana 上 PumpSwap 和 Meteora DAMM v2 资金池的流动性添加与移除。该代币的主要资金池都不在这两者上，因此这里的证据是各资金池报告的储备和交易。",
  "CoinGecko records liquidity adds and removes only for PumpSwap and Meteora DAMM v2 pools on Solana. Events are read for the {count} highest-ranked of them.":
    "CoinGecko 只记录 Solana 上 PumpSwap 和 Meteora DAMM v2 资金池的流动性添加与移除。这里读取其中排名最高的 {count} 个的事件。",
  "CoinGecko records liquidity adds and removes only for PumpSwap and Meteora DAMM v2 pools on Solana, from May 2026.":
    "CoinGecko 只记录 Solana 上 PumpSwap 和 Meteora DAMM v2 资金池自 2026 年 5 月起的流动性添加与移除。",
  "On-chain data by CoinGecko":
    "链上数据来自 CoinGecko",
  "On-chain data provided by GeckoTerminal":
    "链上数据由 GeckoTerminal 提供",
  "Not reported":
    "未报告",
  "{buys} buys · {sells} sells":
    "{buys} 笔买入 · {sells} 笔卖出",
  "Unknown DEX":
    "未知 DEX",
  "Solscan":
    "Solscan",
  "GeckoTerminal":
    "GeckoTerminal",
  "Reported reserves":
    "报告的储备",
  "Volume, 24h":
    "24 小时成交量",
  "{value} in the last hour":
    "最近一小时 {value}",
  "Trades, 24h":
    "24 小时交易",
  "Trades, last hour":
    "最近一小时交易",
  "Pool created":
    "资金池创建于",
  "Events are read for the {count} highest-ranked PumpSwap and Meteora DAMM v2 pools only; this one was not read.":
    "只读取排名最高的 {count} 个 PumpSwap 和 Meteora DAMM v2 资金池的事件；这个资金池未被读取。",
  "CoinGecko has recorded no liquidity adds or removes for this pool since May 2026.":
    "自 2026 年 5 月以来，CoinGecko 未记录到该资金池有任何流动性添加或移除。",
  "Liquidity events need a CoinGecko Analyst plan or above, and this server's key does not include them. Reserves and trades above still apply.":
    "流动性事件需要 CoinGecko Analyst 或更高套餐，而本服务器的密钥不包含此项。上方的储备和交易依然适用。",
  "CoinGecko refused the liquidity events request on this server's plan. Reserves and trades above still apply.":
    "CoinGecko 在本服务器的套餐下拒绝了流动性事件请求。上方的储备和交易依然适用。",
  "CoinGecko answered that it does not record liquidity events for this pool.":
    "CoinGecko 答复称它不记录该资金池的流动性事件。",
  "Liquidity events couldn't be read this time. Reserves and trades above still apply.":
    "这次未能读取流动性事件。上方的储备和交易依然适用。",
  "Recorded liquidity events":
    "已记录的流动性事件",
  "liquidity events":
    "流动性事件",
  "Show fewer":
    "收起",
  "Show all {count} events":
    "显示全部 {count} 个事件",
  "The {count} most recent events.":
    "最近的 {count} 个事件。",
  "Older ones on GeckoTerminal":
    "更早的事件见 GeckoTerminal",
  "Liquidity withdrawn":
    "流动性已提取",
  "Liquidity added":
    "流动性已添加",
  "{value} at the time":
    "当时价值 {value}",
  "{base} {baseUnit} and {quote} {quoteUnit}, exactly as recorded":
    "{base} {baseUnit} 和 {quote} {quoteUnit}，与记录完全一致",
  "{base} {baseUnit} + {quote} {quoteUnit}":
    "{base} {baseUnit} + {quote} {quoteUnit}",
  "Transaction {hash}":
    "交易 {hash}",

  /* History and saving */
  "{time} · sample of {amount}":
    "{time} · 示例，{amount}",
  "{time} · wallet, {amount}":
    "{time} · 钱包，{amount}",
  "Save checks to your account and compare them over time: the same input amount, before and after, with the source and time on each side.":
    "把检查保存到你的账户并随时间比较：相同的输入数量，前后对照，每一侧都注明来源和时间。",
  "Sign in to see your history":
    "登录查看你的历史",
  "Samples run without signing in, and nothing is saved unless you save it.":
    "示例无需登录即可运行，除非你主动保存，否则不会保存任何内容。",
  "Loading saved checks…":
    "正在加载已保存的检查…",
  "Saved checks aren't set up on this server yet, so there is no history to show.":
    "本服务器尚未启用已保存的检查，因此没有可显示的历史。",
  "One saved check no longer matches the result its seal covered, so it is not shown.":
    "有一个已保存的检查与其封印所覆盖的结果不再一致，因此不予显示。",
  "{count} saved checks no longer match the results their seals covered, so they are not shown.":
    "有 {count} 个已保存的检查与其封印所覆盖的结果不再一致，因此不予显示。",
  "No saved checks for {unit} yet. Run a check, then save it. Two saved checks of this position can be compared.":
    "{unit} 还没有已保存的检查。运行一次检查，然后保存。该仓位有两个已保存的检查即可比较。",
  "One saved check. Save another check of {unit} later to compare the two.":
    "已保存一个检查。稍后再保存一次 {unit} 的检查，即可比较两者。",
  "Before and after":
    "前后对比",
  "Compare":
    "比较",
  "With":
    "与",
  "Pick two different checks to compare.":
    "请选择两个不同的检查进行比较。",
  "Before":
    "之前",
  "After":
    "之后",
  "Quoted proceeds at the same input":
    "相同输入下的报价所得",
  "Only sizes tested with exactly the same number of tokens in both checks are compared. Proceeds are the USDC Jupiter expected to deliver; the shortfall is against CoinGecko's price at each check's own time.":
    "只比较两次检查中以完全相同代币数量测试的规模。所得是 Jupiter 预计交付的 USDC；缺口以每次检查当时的 CoinGecko 价格为准。",
  "The position was a different size in these checks, so each percentage stands for a different number of tokens. Only identical amounts are compared.":
    "这两次检查时仓位大小不同，因此同一百分比代表不同的代币数量。只比较完全相同的数量。",
  "No input amount was tested in both checks, so there is nothing to compare like for like.":
    "没有任何输入数量在两次检查中都测试过，因此无法进行同口径比较。",
  "Tested in one check only, not compared":
    "只在一次检查中测试，不作比较",
  "{amount} {unit} ({share}), before only":
    "{amount} {unit}（{share}），仅之前",
  "{amount} {unit} ({share}), after only":
    "{amount} {unit}（{share}），仅之后",
  "{amount} {unit} position · tolerance {value} bps":
    "仓位 {amount} {unit} · 容忍度 {value} bps",
  "{share}: {value} bps shortfall":
    "{share}：缺口 {value} bps",
  "quotes":
    "报价",
  "pool reserves":
    "资金池储备",
  "Sealed by Elyra · SHA-256 {digest}":
    "由 Elyra 封印 · SHA-256 {digest}",
  "Not comparable":
    "无法比较",
  "Unchanged":
    "无变化",
  "More proceeds":
    "所得增加",
  "Less proceeds":
    "所得减少",
  "{value} USDC, exactly":
    "{value} USDC，精确值",
  "{before} then {after}":
    "先 {before}，后 {after}",
  "Input":
    "输入",
  "Before (USDC)":
    "之前（USDC）",
  "After (USDC)":
    "之后（USDC）",
  "Shortfall, bps":
    "缺口（bps）",
  "Reading":
    "解读",
  "The same input amount, before and after":
    "相同输入数量的前后对比",
  "Reported reserves fell {usd} ({pct}). CoinGecko recorded one liquidity withdrawal from this pool between these checks.":
    "报告的储备减少了 {usd}（{pct}）。在这两次检查之间，CoinGecko 记录到该资金池有一次流动性提取。",
  "Reported reserves fell {usd} ({pct}). CoinGecko recorded {count} liquidity withdrawals from this pool between these checks.":
    "报告的储备减少了 {usd}（{pct}）。在这两次检查之间，CoinGecko 记录到该资金池有 {count} 次流动性提取。",
  "Reported reserves fell {usd} ({pct}). An observation, not a withdrawal: CoinGecko recorded none for this pool between these checks, and a lower price lowers reserves too.":
    "报告的储备减少了 {usd}（{pct}）。这是一项观察，并非提取：在这两次检查之间 CoinGecko 未记录到该资金池有任何提取，而价格下跌同样会降低储备。",
  "Reported reserves fell {usd} ({pct}). An observation: the events saved with the later check don't reach back to the earlier one, so an earlier withdrawal would not show here.":
    "报告的储备减少了 {usd}（{pct}）。这是一项观察：随较晚检查保存的事件未能追溯到较早的检查，因此更早的提取不会显示在这里。",
  "Reported reserves fell {usd} ({pct}). An observation: no liquidity events were read for this pool, so a withdrawal can be neither confirmed nor ruled out.":
    "报告的储备减少了 {usd}（{pct}）。这是一项观察：该资金池没有读取到流动性事件，因此既无法确认也无法排除提取。",
  "Reported reserves rose {usd} ({pct}).":
    "报告的储备增加了 {usd}（{pct}）。",
  "Reported reserves are unchanged.":
    "报告的储备没有变化。",
  "CoinGecko did not report reserves for this pool in one of the checks.":
    "其中一次检查中 CoinGecko 未报告该资金池的储备。",
  "Reported reserves, same pool":
    "报告的储备（同一资金池）",
  "USD reserves as CoinGecko reported them at each check's time, for pools in both checks' top pools. Reserves move with price as well as with deposits and withdrawals; only a recorded removal is called a withdrawal.":
    "两次检查的主要资金池中共同出现的资金池，在每次检查时 CoinGecko 报告的美元储备。储备会随价格变动，也会随存入和提取变动；只有已记录的移除才称为提取。",
  "No pool is in both checks' top pools, so no reserves can be compared.":
    "没有资金池同时出现在两次检查的主要资金池中，因此无法比较储备。",
  "One pool was in only one check's top pools, so it is not compared.":
    "有一个资金池只出现在其中一次检查的主要资金池中，因此不作比较。",
  "{count} pools were in only one check's top pools, so they are not compared.":
    "有 {count} 个资金池只出现在其中一次检查的主要资金池中，因此不作比较。",
  "One saved check":
    "一个已保存的检查",
  "{count} saved checks, newest first":
    "{count} 个已保存的检查，最新的在前",
  "Keep":
    "保留",
  "Delete the check from {time}":
    "删除 {time} 的检查",
  "Exit check views":
    "退出检查视图",
  "This check is too old to save. Run it again, then save the new one.":
    "这次检查太旧，无法保存。请重新运行，然后保存新的结果。",
  "Your history for Exit Watch is full. Delete older saved checks to save new ones.":
    "你的 Exit Watch 历史已满。删除较早的已保存检查后才能保存新的。",
  "Saved checks aren't set up on this server yet.":
    "本服务器尚未启用已保存的检查。",
  "This check couldn't be verified as Elyra's own result, so it wasn't saved. Run it again.":
    "无法验证这次检查是 Elyra 自己计算的结果，因此未保存。请重新运行。",
  "Too many saves. Try again in a minute.":
    "保存次数过多。请一分钟后再试。",
  "Sign in again to save this check.":
    "请重新登录以保存这次检查。",
  "The check couldn't be saved. Try again.":
    "未能保存这次检查。请重试。",
  "Sign in to save":
    "登录以保存",
  "Saved checks can be compared over time. Signed out, nothing is stored.":
    "已保存的检查可以随时间进行比较。未登录时不会存储任何内容。",
  "Saving checks isn't available on this server.":
    "本服务器不支持保存检查。",
  "Your account couldn't be read just now, so this check can't be saved. Run it again shortly.":
    "暂时无法读取你的账户，因此这次检查无法保存。请稍后重新运行。",
  "Saved to history":
    "已保存到历史",
  "Already in your history":
    "已在你的历史中",
  "Save to history":
    "保存到历史",
  "Open history":
    "打开历史",
  "Saves these exact figures, as Elyra computed them.":
    "按 Elyra 计算的结果原样保存这些数字。",
  "That is more than this wallet can sell in one swap now.":
    "这超过了此钱包现在一次兑换能卖出的数量。",
  "You already watch this exact size.":
    "你已经在监测这个确切的数量。",
  "You watch as many sizes as an account can. Remove one to add another.":
    "你监测的数量已达到账户上限。移除一个后才能添加新的。",
  "This wallet holds none of that token now.":
    "此钱包现在不持有该代币。",
  "This account has no Solana wallet to read.":
    "此账户没有可读取的 Solana 钱包。",
  "This alert watches another wallet. Sign in with that wallet to change its size.":
    "此提醒监测的是另一个钱包。请用那个钱包登录后再更改数量。",
  "Exit Watch alerts are not set up on this server yet.":
    "此服务器尚未启用 Exit Watch 提醒。",
  "Too many changes. Try again in a minute.":
    "更改过于频繁。请一分钟后再试。",
  "The alert changed while this was saved. Try again.":
    "保存时该提醒已被更改。请重试。",
  "Sign in to watch a size.":
    "登录后即可监测一个数量。",
  "The network did not answer. Nothing was changed.":
    "网络没有响应。未做任何更改。",
  "That could not be saved. Nothing was changed.":
    "无法保存。未做任何更改。",
  "CoinGecko's price was too old to judge against":
    "CoinGecko 价格过旧，无法作为判断依据",
  "CoinGecko had no price to judge against":
    "CoinGecko 没有可用于判断的价格",
  "CoinGecko could not be reached":
    "无法连接 CoinGecko",
  "Jupiter's rate limit was reached":
    "已达到 Jupiter 的请求频率上限",
  "Jupiter's quote failed or did not answer in time":
    "Jupiter 报价失败或未及时响应",
  "Jupiter's quote was too old to judge against":
    "Jupiter 报价过旧，无法作为判断依据",
  "Jupiter does not quote a size this small":
    "Jupiter 不为这么小的数量报价",
  "The wallet's balance could not be read":
    "无法读取钱包余额",
  "Your watched sizes could not be read.":
    "无法读取你监测的数量。",
  "One size watched":
    "正在监测 1 个数量",
  "{count} sizes watched":
    "正在监测 {count} 个数量",
  "Run a check, then choose a size to watch.":
    "先运行一次检查，再选择要监测的数量。",
  "Watch a size":
    "监测一个数量",
  "Elyra re-quotes the exact size you choose and tells you once when selling it would cost more than your limit. It re-arms once a check is back at or under 90% of the limit. Alerts only read and tell; nothing is traded.":
    "Elyra 会为你选择的确切数量重新报价，并在卖出成本超过你的上限时通知你一次。当某次检查回到上限的 90% 或以下时，提醒会重新启用。提醒只读取和通知，不会进行任何交易。",
  "Watching {amount} {unit}. Its first reading comes with the next check, within five minutes.":
    "正在监测 {amount} {unit}。首次读数将在下一次检查中得到，五分钟内。",
  "Size to watch, from this check":
    "要监测的数量（来自本次检查）",
  "Already watched":
    "已在监测",
  "Your limit":
    "你的上限",
  "The most you would give up against CoinGecko's price to sell this size, in whole basis points. 100 bps is 1%.":
    "卖出这个数量时愿意相对 CoinGecko 价格让出的上限，以整数基点计。100 bps 即 1%。",
  "Watch this size":
    "监测这个数量",
  "Use a whole number of basis points from {min} to {max}.":
    "请输入 {min} 到 {max} 之间的整数基点。",
  "Re-quoted on a schedule. You are told once when it goes from within your limit to over it, or when no route is left.":
    "按计划重新报价。当它从上限以内变为超过上限，或不再有路由时，你会收到一次通知。",
  "Re-quoted about every {minutes} minutes. You are told once when it goes from within your limit to over it, or when no route is left.":
    "大约每 {minutes} 分钟重新报价一次。当它从上限以内变为超过上限，或不再有路由时，你会收到一次通知。",
  "It re-arms once a check is back at or under {bps} bps.":
    "当某次检查回到 {bps} bps 或以下时，提醒会重新启用。",
  "{bps} bps now · over this check's tolerance":
    "当前 {bps} bps · 超过本次检查的容差",
  "{bps} bps now":
    "当前 {bps} bps",
  "No route at this check":
    "本次检查没有路由",
  "Not priced at this check":
    "本次检查未报价",
  "Also sent to Telegram and as a push to your phone.":
    "也会发送到 Telegram，并推送到你的手机。",
  "Also sent to Telegram.":
    "也会发送到 Telegram。",
  "Also sent as a push to your phone.":
    "也会推送到你的手机。",
  "Exit Watch alerts are on, but no Telegram chat or phone is linked.":
    "Exit Watch 提醒已开启，但没有关联 Telegram 聊天或手机。",
  "A crossing goes to your notification bell and the app's inbox.":
    "越过上限时会发送到你的通知铃铛和应用收件箱。",
  "A crossing goes to your notification bell.":
    "越过上限时会发送到你的通知铃铛。",
  "Telegram and push are off for Exit Watch alerts.":
    "Exit Watch 提醒的 Telegram 和推送已关闭。",
  "Wallet below this size":
    "钱包余额低于此数量",
  "Waiting for its first reading":
    "等待首次读数",
  "Alerted · re-arms at {bps} bps":
    "已提醒 · 在 {bps} bps 时重新启用",
  "Within your limit":
    "在你的上限以内",
  "No route · alerts once one is back within your limit":
    "没有路由 · 回到上限以内后才会再次提醒",
  "Over your limit · alerts once it is back within":
    "超过你的上限 · 回到上限以内后才会再次提醒",
  "limit {bps} bps":
    "上限 {bps} bps",
  "Last reading: no route to sell this size":
    "最近读数：没有卖出这个数量的路由",
  "Last reading: {bps} bps under CoinGecko's price":
    "最近读数：低于 CoinGecko 价格 {bps} bps",
  "Last reading":
    "最近读数",
  "no route":
    "没有路由",
  "Last check {time}: {reason}. The reading before it stands; it tries again in a few minutes.":
    "最近一次检查（{time}）：{reason}。之前的读数保持不变；几分钟后会再试。",
  "This wallet can now sell {balance} {unit}, less than the size watched. It is not re-quoted until that changes.":
    "此钱包现在能卖出 {balance} {unit}，少于监测的数量。在这一点改变之前不会重新报价。",
  "This wallet holds none of this token now. It is not re-quoted until that changes.":
    "此钱包现在不持有该代币。在这一点改变之前不会重新报价。",
  "Watch {balance} {unit} instead":
    "改为监测 {balance} {unit}",
  "Alerted {time}: no route":
    "已提醒（{time}）：没有路由",
  "Alerted {time}: {bps} bps":
    "已提醒（{time}）：{bps} bps",
  "Remove the alert for {amount} {unit}":
    "移除 {amount} {unit} 的提醒",
  "Resuming starts from a fresh reading.":
    "恢复后会从新的读数开始。",
  "Exit Watch: no route":
    "Exit Watch：没有路由",
  "Exit Watch: past your limit":
    "Exit Watch：超过你的上限",
  "Jupiter found no route to sell {size} {token} into USDC.":
    "Jupiter 找不到将 {size} {token} 卖成 USDC 的路由。",
  "Selling {size} {token} would be {shortfall} bps under CoinGecko's price. Your limit is {limit} bps.":
    "卖出 {size} {token} 将低于 CoinGecko 价格 {shortfall} bps。你的上限是 {limit} bps。",
  "This sale is no longer on record. Review it again from Exit Watch.":
    "这笔卖出已不在记录中。请从 Exit Watch 重新审核。",
  "The check behind this sale is more than 30 minutes old. Run it again to review a sale.":
    "这笔卖出所依据的检查已超过 30 分钟。请重新运行检查后再审核卖出。",
  "This swap is no longer the size you checked, so it was not linked to Exit Watch.":
    "这笔兑换已不是你检查的规模，因此没有关联到 Exit Watch。",
  "This sale was chosen for a different wallet than the one signed in.":
    "这笔卖出是为另一个钱包选择的，不是当前登录的钱包。",
  "Your wallet can no longer sell this size in one swap.":
    "你的钱包已无法在一笔兑换中卖出这个规模。",
  "Your wallet's balance could not be read just now, so nothing was quoted. Try again shortly.":
    "暂时无法读取你的钱包余额，因此没有报价。请稍后重试。",
  "Jupiter's order was not for exactly this size into USDC, so nothing was offered to sign.":
    "Jupiter 的订单并非恰好以这个规模兑换成 USDC，因此没有提供可签名的交易。",
  "Exit Watch could not record this order, so nothing was offered to sign. Try again.":
    "Exit Watch 无法记录这笔订单，因此没有提供可签名的交易。请重试。",
  "Exit Watch sales are not set up on this server yet.":
    "此服务器尚未设置 Exit Watch 卖出。",
  "Exit Watch could not reach its records. Try again shortly.":
    "Exit Watch 无法访问其记录。请稍后重试。",
  "+{value} bps against CoinGecko's price":
    "比 CoinGecko 价格高 {value} bps",
  "{value} bps under CoinGecko's price":
    "低于 CoinGecko 价格 {value} bps",
  "From Exit Watch":
    "来自 Exit Watch",
  "From Exit Watch · {share} of your {token}":
    "来自 Exit Watch · 你的 {token} 的 {share}",
  "Your check estimated about {usdc} USDC for {size} {token}":
    "你的检查估计 {size} {token} 约可得 {usdc} USDC",
  "Jupiter indicative quote at {time}, with no wallet named. Context only.":
    "Jupiter 参考报价，时间 {time}，未指定钱包。仅供参考。",
  "CoinGecko's price read at {time}.":
    "CoinGecko 价格读取于 {time}。",
  "Getting a quote reads your balance again and asks Jupiter for an order for your wallet. That order, not the estimate, is what you approve.":
    "获取报价时会重新读取你的余额，并向 Jupiter 请求为你的钱包构建的订单。你批准的是这笔订单，而不是估计值。",
  "The order below is what you approve":
    "你批准的是下方这笔订单",
  "Built for your wallet at {time}: about {out} USDC, at least {min} USDC.":
    "于 {time} 为你的钱包构建：约 {out} USDC，至少 {min} USDC。",
  "Jupiter's fee is inside that estimate.":
    "Jupiter 的费用已包含在该估计中。",
  "Jupiter's fee, {bps} bps, is inside that estimate.":
    "Jupiter 的费用 {bps} bps 已包含在该估计中。",
  "Network fees are paid in SOL by your wallet, on top.":
    "网络费用由你的钱包另行以 SOL 支付。",
  "Network fees, about {sol} SOL, are paid by your wallet, on top.":
    "网络费用约 {sol} SOL，由你的钱包另行支付。",
  "Exit Watch keeps this order and its signature to check what you receive.":
    "Exit Watch 会保存这笔订单及其签名，用于核对你实际收到的金额。",
  "Sunrise quotes this token across its own routes, which Exit Watch cannot record. The swap works as usual.":
    "Sunrise 通过自己的路由为这个代币报价，Exit Watch 无法记录。兑换照常进行。",
  "There is nothing to sign for this quote, so nothing was linked.":
    "这个报价没有可签名的交易，因此没有关联任何内容。",
  "It can sell {available} {token} now. Run the check again for its sizes.":
    "它现在可以卖出 {available} {token}。请重新运行检查以获取新的规模。",
  "Swap without linking it to Exit Watch":
    "兑换但不关联到 Exit Watch",
  "This is no longer the size you checked, so it will not be linked to Exit Watch or get a receipt.":
    "这已不是你检查的规模，因此不会关联到 Exit Watch，也不会生成收据。",
  "Use the checked size: {size} {token}":
    "使用检查过的规模：{size} {token}",
  "Not linked to Exit Watch. This is an ordinary swap.":
    "未关联到 Exit Watch。这是一笔普通兑换。",
  "Link it to the check again":
    "重新关联到检查",
  "This check is more than 30 minutes old. Run it again to review a sale.":
    "这次检查已超过 30 分钟。请重新运行后再审核卖出。",
  "Your wallet no longer holds this token. Run the check again.":
    "你的钱包已不再持有这个代币。请重新运行检查。",
  "Your wallet can no longer sell this size in one swap. It can sell {available} {token} now. Run the check again.":
    "你的钱包已无法在一笔兑换中卖出这个规模。它现在可以卖出 {available} {token}。请重新运行检查。",
  "This check couldn't be confirmed as Elyra's own result. Run it again.":
    "无法确认这次检查是 Elyra 自己的结果。请重新运行。",
  "Sample quantities are read-only. Check a holding in your wallet to review a sale.":
    "示例数量为只读。请检查你钱包中的持仓后再审核卖出。",
  "Only a size Jupiter quoted in this check can be reviewed for sale.":
    "只有这次检查中 Jupiter 报价过的规模才能审核卖出。",
  "Reviewing a sale from a check isn't available on this server yet.":
    "此服务器尚不支持从检查中审核卖出。",
  "Too many reviews at once. Try again in a minute.":
    "同时审核的次数过多。请一分钟后重试。",
  "Sign in to review a sale.":
    "登录后审核卖出。",
  "This account has no Solana wallet to sell from.":
    "此账户没有可用于卖出的 Solana 钱包。",
  "Your wallet couldn't be read just now. Try again shortly.":
    "暂时无法读取你的钱包。请稍后重试。",
  "This sale couldn't be set up. Nothing was sent.":
    "无法设置这笔卖出。没有发送任何内容。",
  "Sample quantities are read-only. To review a sale, check a holding in your wallet.":
    "示例数量为只读。要审核卖出，请检查你钱包中的持仓。",
  "Review swap opens Elyra's swap with that size, sold into USDC. It reads your balance again and asks Jupiter for a fresh order for your wallet; that order, not this check, is what you approve and sign.":
    "“审核兑换”会以这个规模打开 Elyra 的兑换，卖成 USDC。它会重新读取你的余额，并向 Jupiter 请求为你的钱包构建的新订单；你批准并签名的是这笔订单，而不是这次检查。",
  "Sale sent: {size} {token}":
    "卖出已发送：{size} {token}",
  "Exit Watch kept its signature to check what you received. Run the check again to see what is left.":
    "Exit Watch 已保存其签名，用于核对你收到的金额。重新运行检查以查看剩余持仓。",
  "Jupiter quoted none of these sizes, so there is nothing to review.":
    "Jupiter 没有为这些规模报价，因此没有可审核的内容。",
  "About {usdc} USDC in this check":
    "这次检查中约 {usdc} USDC",
  "Review swap: {share} of your {token}":
    "审核兑换：你的 {token} 的 {share}",
  "Sell a size":
    "卖出一个规模",
  "The check's quotes are indicative: Jupiter answered without a wallet named. A sale is a new order built for your wallet in Elyra's swap, after your balance is read again, and you sign it there. Exit Watch keeps that order and its signature so what you received can be checked.":
    "检查中的报价仅供参考：Jupiter 在未指定钱包的情况下给出。卖出是在重新读取你的余额后，在 Elyra 的兑换中为你的钱包构建的新订单，你在那里签名。Exit Watch 会保存这笔订单及其签名，以便核对你收到的金额。",

  /* Execution receipts (Part 7) */
  "Receipts":
    "收据",
  "Rejected":
    "已拒绝",
  "Unsupported":
    "不支持",
  "Not checked yet.":
    "尚未核对。",
  "Not on-chain yet. Solana usually shows a swap within seconds; Exit Watch checks again.":
    "尚未上链。Solana 通常在几秒内显示兑换；Exit Watch 会再次核对。",
  "The network has this transaction, but its details aren't readable yet. Exit Watch checks again.":
    "网络已有这笔交易，但其详情暂时无法读取。Exit Watch 会再次核对。",
  "The Solana network couldn't be reached to check this sale. Try again shortly.":
    "无法连接 Solana 网络来核对这笔卖出。请稍后重试。",
  "This server has no Solana connection configured, so it can't check sales.":
    "此服务器未配置 Solana 连接，因此无法核对卖出。",
  "This transaction landed and failed, so nothing was sold. The network fee was still paid.":
    "这笔交易已上链但执行失败，因此没有卖出任何资产。网络费仍已支付。",
  "This transaction never landed: it is past the time it could be included, and the network has no record of it. Nothing was sold and no fee was paid.":
    "这笔交易从未上链：已超过可被打包的时间，且网络没有它的记录。没有卖出任何资产，也没有支付费用。",
  "The transaction under this sale's signature isn't the order Exit Watch recorded, so it isn't counted as this sale.":
    "这笔卖出的签名对应的交易不是 Exit Watch 记录的订单，因此不计为这笔卖出。",
  "That transaction wasn't signed and paid for by the wallet the order was built for.":
    "那笔交易不是由订单所针对的钱包签名并付费的。",
  "That transaction didn't take {token} from your wallet.":
    "那笔交易没有从你的钱包中转出 {token}。",
  "That transaction took a different amount of {token} than the order was for, so its USDC can't be compared with the order's.":
    "那笔交易转出的 {token} 数量与订单不同，因此其 USDC 无法与订单相比较。",
  "That transaction paid no USDC to your wallet.":
    "那笔交易没有向你的钱包支付 USDC。",
  "This sale also moved other tokens in your wallet, so Exit Watch can't state it as a plain sale. What moved is listed below.":
    "这笔卖出还变动了你钱包中的其他代币，因此 Exit Watch 无法将其认定为单纯的卖出。变动明细列在下方。",
  "Your SOL fell by more than the sale, the fee and account deposits explain, and the transaction's own transfers don't account for the rest, so Exit Watch doesn't state a verified figure.":
    "你的 SOL 减少的数量超出了卖出、手续费和账户押金所能解释的范围，交易本身的转账也无法说明剩余部分，因此 Exit Watch 不给出已验证的数字。",
  "The network returned this transaction without its execution record, so its outcome can't be read.":
    "网络返回的这笔交易缺少执行记录，因此无法读取其结果。",
  "Execution receipt":
    "成交收据",
  "Sold {size} {token} · {share} of your {token}":
    "卖出 {size} {token} · 你的 {token} 的 {share}",
  "Sent {time}":
    "发送于 {time}",
  "Three figures in USDC":
    "三个以 USDC 计的数字",
  "For the same {size} {token}, in USDC:":
    "对同样的 {size} {token}，以 USDC 计：",
  "CoinGecko benchmark at review":
    "审核时的 CoinGecko 基准",
  "No CoinGecko price was read when this order was reviewed.":
    "审核这笔订单时没有读取到 CoinGecko 价格。",
  "CoinGecko had no usable price for this token or for USDC when this order was reviewed.":
    "审核这笔订单时，CoinGecko 没有这个代币或 USDC 的可用价格。",
  "{token} at ${token_usd} ÷ USDC at ${usdc_usd}":
    "{token} 价格 ${token_usd} ÷ USDC 价格 ${usdc_usd}",
  "observed {time}":
    "观测于 {time}",
  "stale":
    "已过时",
  "Final executable quote":
    "最终可执行报价",
  "order built for your wallet {time}":
    "为你的钱包构建订单于 {time}",
  "at least {min} USDC":
    "至少 {min} USDC",
  "Jupiter's fee, {bps} bps, is inside it":
    "已含 Jupiter 的 {bps} bps 费用",
  "Net USDC received on-chain":
    "链上实收 USDC 净额",
  "Only a verified receipt states what arrived.":
    "只有已验证的收据才会给出实际到账金额。",
  "Solana RPC":
    "Solana RPC",
  "your wallet's USDC balance change":
    "你钱包的 USDC 余额变化",
  "Differences":
    "差额",
  "Differences, for the same {size} {token}:":
    "差额，对同样的 {size} {token}：",
  "Benchmark → quote":
    "基准 → 报价",
  "The route, price impact and Jupiter's fee, as quoted.":
    "报价时的路由、价格影响和 Jupiter 费用。",
  "Quote → fill":
    "报价 → 成交",
  "What changed between the quote and execution.":
    "从报价到执行之间的变化。",
  "Paid in SOL":
    "以 SOL 支付",
  "Paid in SOL from your wallet, separately — never taken from the USDC above:":
    "从你的钱包以 SOL 另行支付——绝不从上面的 USDC 中扣除：",
  "From the transaction's on-chain record.":
    "来自这笔交易的链上记录。",
  "Token account deposits":
    "代币账户押金",
  "Rent held by token accounts; it comes back when an account is closed.":
    "代币账户占用的租金；关闭账户时会退回。",
  "Other SOL paid":
    "其他 SOL 支出",
  "Sent by this transaction beyond the fee and deposits, such as a tip.":
    "这笔交易在手续费和押金之外发出的 SOL，例如小费。",
  "What moved in your wallet":
    "你钱包中的变动",
  "What moved in your wallet:":
    "你钱包中的变动：",
  "Earlier check, indicative":
    "早前检查（仅供参考）",
  "Exit Watch's check at {time} estimated {usdc} for this size. Jupiter answered with no wallet named: context, not one of the figures above.":
    "Exit Watch 在 {time} 的检查估算这个规模可得 {usdc}。Jupiter 是在未指定钱包的情况下给出的：仅作背景参考，不属于上面的数字。",
  "View on Solana Explorer":
    "在 Solana Explorer 中查看",
  "Check again":
    "再次核对",
  "Checked {time}":
    "核对于 {time}",
  "Receipts aren't set up on this server yet.":
    "此服务器尚未设置收据功能。",
  "Too many checks at once. Try again in a minute.":
    "同时核对的次数过多。请一分钟后重试。",
  "Sign in to see your receipts.":
    "登录后查看你的收据。",
  "That signature is not the one Exit Watch recorded for this sale, so it was not checked.":
    "该签名不是 Exit Watch 为这笔卖出记录的签名，因此未进行核对。",
  "This sale has no transaction to check.":
    "这笔卖出没有可核对的交易。",
  "This receipt couldn't be checked just now. Try again shortly.":
    "暂时无法核对这张收据。请稍后重试。",
  "Checking the transaction on-chain…":
    "正在链上核对交易…",
  "Sign in to see the receipts of sales you made from Exit Watch.":
    "登录后查看你从 Exit Watch 发起的卖出的收据。",
  "Loading your receipts…":
    "正在加载你的收据…",
  "No sales yet. When you sell a size from an exit check, its receipt appears here: what CoinGecko's price implied, what Jupiter's order said, and what arrived on-chain.":
    "还没有卖出。当你从退出检查中卖出一个规模后，它的收据会显示在这里：CoinGecko 价格对应的金额、Jupiter 订单给出的金额，以及链上实际到账的金额。",
  "Sales you made from Exit Watch, newest first. Each is checked against the order you approved and the chain's own record.":
    "你从 Exit Watch 发起的卖出，最新的在前。每一笔都会与你批准的订单及链上记录进行核对。",

  /* Tokenized shares (Part 9) */
  "A tokenized {ticker} share, listed on {exchange}":
    "{ticker} 的代币化股票，在 {exchange} 上市",
  "The share behind it":
    "背后的股票",
  "This token stands for {ticker} shares. Its exit is judged against CoinGecko's on-chain price of the token: what its own market on Solana pays. The share's price is a separate reference, never the benchmark.":
    "这个代币代表 {ticker} 股票。它的退出以 CoinGecko 给出的该代币链上价格为基准，也就是它在 Solana 上自己的市场所支付的价格。股票价格只是单独的参考，从不作为基准。",
  "Backed's xStocks":
    "Backed 的 xStocks",
  "Ondo Global Markets":
    "Ondo Global Markets",
  "Shares per token":
    "每个代币对应的股数",
  "The mint's Token-2022 multiplier. The issuer raises it as dividends are reinvested, and wallets that apply it show the stored amount times it. Quotes and CoinGecko's price are per stored token, so the exit above needs no adjustment.":
    "铸币账户的 Token-2022 乘数。发行方会在股息再投资时提高它，应用它的钱包显示的是存储数量乘以它。报价和 CoinGecko 价格都按存储的代币计算，所以上面的退出结果不需要调整。",
  "the mint's multiplier":
    "铸币账户的乘数",
  "The mint couldn't be read just now.":
    "暂时无法读取铸币账户。",
  "Set to change to {multiplier} from {date}.":
    "将于 {date} 起变为 {multiplier}。",
  "This position":
    "这个仓位",
  "{amount} {ticker} shares":
    "{amount} 股 {ticker}",
  "{ticker} share":
    "{ticker} 股价",
  "Share prices aren't set up on this server.":
    "此服务器未配置股票价格。",
  "The share's price couldn't be read just now.":
    "暂时无法读取股票价格。",
  "At the share price":
    "按股票价格计算",
  "A separate reference, not the benchmark.":
    "单独的参考，不是基准。",
  "A tokenized share is a token issued against the share, not the share itself. Its issuer does not offer it to US persons.":
    "代币化股票是以股票为依据发行的代币，并不是股票本身。其发行方不向美国人士提供。",
  "regular session":
    "常规交易时段",
  "after hours":
    "盘后",
  "market closed, last close":
    "已休市，最近收盘价",
  "session not reported":
    "未报告交易时段",
  "outside regular hours":
    "常规时段之外",
};
