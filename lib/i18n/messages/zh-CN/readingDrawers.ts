import type { Messages } from "../../translate";

/* Simplified Chinese — the reading drawers' redesign: the Daily Briefing's
   edition header, the Events feed's actions and filters, the Desk's question
   and quota states, Scout's Read, Smart money and Auto-buys tabs, and the
   account menu's sign-in badge (lib/account.ts). */

export const readingDrawers: Messages = {
  /* Account menu: how the person signed in */
  "Wallet sign-in":
    "钱包登录",
  "{client} wallet":
    "{client} 钱包",
  "Guest account":
    "访客账户",
  "{method} account":
    "{method} 账户",

  /* Daily Briefing */
  "Sources:":
    "来源：",
  "No edition was published for {date}. This is the latest, {shown}.":
    "{date} 没有发布简报。这是最新一期，{shown}。",
  "That link does not name an edition. This is the latest, {shown}.":
    "该链接没有指向任何一期简报。这是最新一期，{shown}。",
  "Editions":
    "往期",
  "No older edition":
    "没有更早的一期",
  "Older edition: {date}":
    "上一期：{date}",
  "This is the latest edition":
    "这是最新一期",
  "Newer edition: {date}":
    "下一期：{date}",
  "Published {time} UTC · 1 development":
    "发布于 UTC {time} · 1 条动态",
  "Copy the {date} briefing as text":
    "以文本复制 {date} 的简报",
  "Copied the {date} briefing":
    "已复制 {date} 的简报",
  "Could not copy the briefing":
    "无法复制简报",
  "Developments":
    "动态",

  /* Events */
  "Category:":
    "类别：",
  "Liked":
    "已点赞",
  "Remove from saved":
    "取消收藏",
  "Copied a link to “{title}”":
    "已复制“{title}”的链接",
  "Nothing under {filter} yet":
    "“{filter}”下暂无内容",
  "No event in the feed matches this filter. Elyra posts here as things happen.":
    "动态中没有符合此筛选的事件。有事发生时，Elyra 会在这里发布。",
  "Show all events":
    "显示全部事件",
  "Hacks":
    "黑客攻击",
  "Collapses":
    "崩盘",
  "Upgrades & halvings":
    "升级与减半",
  "ETFs & regulation":
    "ETF 与监管",
  "Markets & milestones":
    "市场与里程碑",
  "Hack":
    "黑客攻击",
  "Upgrade":
    "升级",
  "Halving":
    "减半",
  "ETF":
    "ETF",
  "Regulation":
    "监管",
  "Milestone":
    "里程碑",
  "Market move":
    "市场异动",

  /* Desk */
  "Will {market} close higher in {horizon}?":
    "{market} 会在 {horizon}后收高吗？",
  "The desk is in session. The next one can be convened when it finishes.":
    "委员会正在开会。本次结束后才能召集下一次。",
  "You have used today's {perDay} sessions. More open at 00:00 UTC.":
    "今天的 {perDay} 次会议已用完。UTC 00:00 后可再召集。",
  "No voting member is seated on this deployment. The desk needs at least two.":
    "此部署没有可投票的成员入座。委员会至少需要两名。",
  "Only 1 voting member is seated on this deployment. The desk needs at least two.":
    "此部署只有 1 名可投票的成员入座。委员会至少需要两名。",
  "1 voting member":
    "1 名投票成员",
  "{count} voting members":
    "{count} 名投票成员",
  "{left} of {perDay} sessions left today":
    "今天还剩 {left}/{perDay} 次会议",
  "Research only":
    "仅供研究",
  "The desk's output is words, a probability and a record. Nothing at the desk places, closes or sizes a trade.":
    "委员会的产出是文字、一个概率和一份记录。它不会下单、平仓或决定仓位大小。",
  "No settled calls yet.":
    "还没有已结算的判断。",
  "Each call is scored when the market settles it, and the board fills in.":
    "每个判断在市场结算时计分，记分板随之填满。",
  "Voting members":
    "投票成员",

  /* Scout · Read */
  "Up to three links at a time. Remove 1 to read the rest.":
    "一次最多三个链接。删除 1 个后即可解读其余链接。",
  "Up to three links at a time. Remove {count} to read the rest.":
    "一次最多三个链接。删除 {count} 个后即可解读其余链接。",
  "“{entry}” is not a link Scout can read. Use a public https address.":
    "“{entry}”不是 Scout 能读取的链接。请使用公开的 https 地址。",
  "Check claims against exchange announcements and wallet activity.":
    "对照交易所公告和钱包动向核查说法。",
  "Up to 3 links, one per line":
    "最多 3 个链接，每行一个",
  "A YouTube video, a post on X or any article.":
    "YouTube 视频、X 上的帖子或任何文章。",
  "Scout cannot tell who wrote pasted text, so nothing in it counts as official.":
    "Scout 无法判断粘贴文本的作者，因此其中任何内容都不算官方说法。",
  "Read sources":
    "解读来源",
  "1 AI run left today of {limit}.":
    "今天的 {limit} 次 AI 运行还剩 1 次。",
  "{left} AI runs left today of {limit}.":
    "今天的 {limit} 次 AI 运行还剩 {left} 次。",
  "New links use a daily AI run. Links already read today are cached and use none.":
    "新链接会占用一次每日 AI 运行。今天已解读过的链接有缓存，不占用次数。",
  "Nothing read here triggers an order.":
    "这里解读的任何内容都不会触发下单。",
  "{count} of {max}":
    "{count}/{max}",

  /* Scout · Smart money */
  "updated {when}":
    "更新于{when}",
  "1 wallet":
    "1 个钱包",
  "{count} wallets":
    "{count} 个钱包",
  "1 against":
    "1 个反向",
  "{count} against":
    "{count} 个反向",
  "Bought in the window:":
    "窗口内买入：",
  "Sold in the window:":
    "窗口内卖出：",
  "Wallets opened that side; against opened the other. The dollar figure is all the cohort bought (longs) or sold (shorts) in that market in the window, opening and closing fills alike.":
    "钱包数是开了该方向的钱包；反向是开了另一方向的钱包。美元数字是这组钱包在窗口内于该市场的全部买入（做多）或卖出（做空），开仓和平仓成交都计在内。",
  "Cohort activity":
    "聪明钱动向",
  "Everything the cohort opened and closed in the window, signal or not. One wallet counts once, however many positions it opened or closed.":
    "这组钱包在窗口内开仓和平仓的全部情况，无论是否构成信号。一个钱包只计一次，无论它开了或平了多少仓位。",
  "Bought":
    "买入",
  "Sold":
    "卖出",
  "Opened:":
    "开仓：",
  "{long} long, {short} short":
    "{long} 多，{short} 空",
  "Closed:":
    "平仓：",
  "Bought and sold are the cohort's fills in that market in the window, in dollars. Opened and closed count wallets, not positions.":
    "买入和卖出是这组钱包在窗口内于该市场的成交额（美元）。开仓和平仓计的是钱包数，不是仓位数。",

  /* Scout · Auto-buys */
  "Wallets must be a whole number from {min} to {max}.":
    "钱包数须为 {min} 至 {max} 的整数。",
  "Trades a day must be a whole number from 1 to {max}.":
    "每天交易次数须为 1 至 {max} 的整数。",
  "Fires when at least the wallets you set, from the most profitable Hyperliquid traders, open the same side of a market within an hour. A rule acts on a market at most once a UTC day.":
    "当 Hyperliquid 最赚钱的交易者中，至少达到你设定数量的钱包在一小时内对同一市场开出同一方向时触发。每条规则对同一市场每个 UTC 日最多执行一次。",
  "Longs only: a listing rule buys and never shorts.":
    "仅做多：上币规则只买入，从不做空。",
  "Threshold and limits":
    "阈值与限额",
  "Limits":
    "限额",
  "Every order also passes your account limits and daily loss limit, and carries its take-profit and stop-loss.":
    "每笔订单还须通过你的账户限额和每日亏损上限，并附带止盈和止损。",
  "Live: this rule places real orders on Hyperliquid with your trading key.":
    "实盘：这条规则会用你的交易密钥在 Hyperliquid 下真实订单。",
  "Articles never trigger trades.":
    "文章从不触发交易。",
  "Create rule":
    "创建规则",
  "Paper or live":
    "模拟或实盘",
  "That is the most rules at once. Delete one to add another.":
    "规则数量已达上限。删除一条才能再添加。",
};
