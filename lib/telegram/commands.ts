import "server-only";

import { ensureConversation, runAgent, UsageLimitError } from "@/lib/agent";
import { formatForTelegram } from "@/lib/agent/format/telegram";
import { reportPrompt } from "@/lib/agent/prompt";
import { normaliseSymbol } from "@/lib/agent/tools/args";
import type { ToolContext } from "@/lib/agent/tools/registry";
import { appUrl, optional } from "@/lib/env";
import { serviceClient } from "@/lib/supabase/server";
import {
  sendChunks,
  sendMessage,
  sendMessageWithButtons,
  startTypingHeartbeat,
  type InlineButton,
} from "@/lib/telegram/api";
import {
  acknowledgePreparedAction,
  resolvePreparedAction,
  storePreparedAction,
} from "@/lib/actions/store";
import { callbackDataFor, tokenFromCallback } from "@/lib/telegram/buttons";
import { featureCommand } from "@/lib/telegram/feature-commands";
import { answerFromTelegram } from "@/lib/telegram/personalized";
import {
  alertView,
  priceView,
  swapView,
  watchView,
} from "@/lib/telegram/actions-views";
import { notificationPreferences } from "@/lib/notifications/preferences";
import { parseResearchIntent } from "@/lib/research/intent";
import {
  backtestMenu,
  handleBacktestCallback,
  isBacktestCallback,
  runView as backtestRunView,
} from "@/lib/telegram/backtest-views";
import {
  handleResearchCallback,
  isResearchCallback,
  recapView,
  signalsView,
  unlocksView,
  yieldView,
} from "@/lib/telegram/research-views";
import { createReport, runReport, signedPdfUrl } from "@/lib/research/store";
import { appUrl as researchAppUrl } from "@/lib/env";
import {
  handlePredictionCallback,
  isPredictionCallback,
  predictionHome,
} from "@/lib/telegram/prediction";
import {
  handleSignalCallback,
  isSignalCallback,
  predictionBasket,
  predictionOrderbook,
  predictionSignal,
} from "@/lib/telegram/prediction-signals";
import {
  activityView,
  defiView,
  marketsView,
  ordersView,
  portfolioView,
  positionsView,
  walletView,
} from "@/lib/telegram/views";

/* ---------------------------------------------------------------------------
   Telegram commands.

   `userId` here is always resolved from `message.from.id` against
   telegram_links, by the webhook, before anything in this file runs. Nothing
   below takes a user identifier from message text — a chat is not a trusted
   channel, and Telegram only vouches for `from.id`.
--------------------------------------------------------------------------- */

const HELP = [
  "<b>Elyra</b> — your markets, research and accounts, in Telegram.",
  "",
  "Ask anything in plain language, or use a command.",
  "",
  "<b>Your capital</b>",
  "/portfolio · /wallet · /positions · /defi · /orders · /activity",
  "/paper — paper account · /automation — rules and positions",
  "/funds — AI funds · /copy — copy trading · /baskets — Poly baskets",
  "/predictions — prediction markets and your exposure",
  "/invest [portfolio] — Intelligent Portfolios and what you hold",
  "/record [name] — your trading record · /whatif &lt;name&gt; sl none",
  "",
  "<b>Markets</b>",
  "/price SOL · /markets [symbol] · /token SOL · /safety &lt;mint&gt;",
  "/sentiment · /macro · /world · /stocks [TSLA] · /arb",
  "/briefing — today's Daily Briefing · /events [hacks]",
  "",
  "<b>Scout and research</b>",
  "/scout &lt;link&gt; — grade a video, post or article",
  "/smartmoney [1h|6h|24h] · /listings · /polyscan [sports]",
  "/research · /recap · /signals SOL · /yield · /unlocks",
  "/report NVDA — sourced company report · /backtest SOL rsi 1h 1y",
  "/strategies [id SOL 2y] — library and backtests · /strategies lab SOL &lt;idea&gt;",
  "/deepresearch [n] — your saved deep research",
  "",
  "<b>Committee and play</b>",
  "/desk — the AI committee · /desk BTC 24h to convene",
  "/arena — points, puzzle and calls",
  "",
  "<b>Alerts and account</b>",
  "/alert SOL &gt; 120 · /alerts · /watch [add|remove] SOL",
  "/autobuys · /agents · /referrals · /swap 1.5 SOL to USDC (preview)",
  "/settings · /unlink · /help",
  "",
  "Your own figures answer only in a private chat. I read and analyse; I cannot place, change or cancel an order, move capital or approve an agent — those happen in Elyra, where you sign.",
].join("\n");

function linkInstructions(): string {
  const username = optional("TELEGRAM_BOT_USERNAME");
  return [
    "<b>This chat is not linked to an Elyra account.</b>",
    "",
    `Open ${escapeText(appUrl())}, use <b>Connect Telegram</b> on the dashboard,`,
    "then send the six-character code here:",
    "",
    "<code>/link ABC234</code>",
    "",
    username === undefined
      ? ""
      : `You can also use the deep link the dashboard shows for @${escapeText(username)}.`,
  ]
    .filter((line) => line.length > 0)
    .join("\n");
}

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* ------------------------------------------------------------------------- */

/** A reply, with the buttons that belong under it. */
export interface CommandReply {
  chunks: string[];
  buttons?: InlineButton[][];
}

/** What the webhook hands to a command. */
export interface CommandInput {
  userId: string;
  chatId: number;
  /* The Telegram account, which is what telegram_links is keyed on. Distinct
     from chatId: they are equal in a private chat and differ in a group. */
  telegramUserId: number;
  text: string;
  sessionWallet: string | null;
  /** Solana, for the unified Personalized context. */
  solanaAddress?: string | null;
  /** The prediction-market account, resolved by the webhook from the profile. */
  polymarketAddress?: string | null;
  /** For `linkChat`, when /link or /start carries a code from THIS chat while
      it is already linked to some account — switching accounts, not merely
      creating the first link, is a state `handleCommand` can reach too. */
  telegramUsername?: string | null;
}

/** Splits "/report SOL" into its parts, ignoring an @botname suffix. */
export function parseCommand(text: string): {
  command: string | null;
  argument: string;
} {
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) return { command: null, argument: trimmed };

  const match = /^\/([a-zA-Z0-9_]+)(?:@\S+)?\s*([\s\S]*)$/.exec(trimmed);
  if (match === null) return { command: null, argument: trimmed };

  return { command: match[1].toLowerCase(), argument: match[2].trim() };
}

/* --- commands that need no model call ------------------------------------ */

/**
 * What is currently being sent, and how to change it.
 *
 * Read-only in chat on purpose. Toggling a notification changes what gets
 * broadcast to this chat, and a tap in Telegram authenticates a chat account
 * rather than the Elyra account behind it — so the switch lives where the
 * session does.
 */
async function alertsSummary(input: CommandInput): Promise<string> {
  const preferences = await notificationPreferences(input.userId);

  const state = (on: boolean) => (on ? "on" : "off");

  return [
    "<b>Alerts</b>",
    "",
    `Price alerts: <b>${state(preferences.priceAlerts)}</b>`,
    `Liquidation warnings: <b>${state(preferences.liquidationAlerts)}</b>`,
    `Large moves: <b>${state(preferences.largeMoves)}</b> (over ${preferences.moveThresholdPct}%)`,
    `Daily summary: <b>${state(preferences.dailySummary)}</b>`,
    `Exit Watch alerts: <b>${state(preferences.exitWatchAlerts)}</b>`,
    "",
    `Change these in Elyra: ${escapeText(appUrl())}`,
  ].join("\n");
}

/**
 * Kicks off a company report and answers immediately.
 *
 * The pipeline runs in `after()`, and the result arrives as a second message
 * rather than by editing the first — a report that took eight seconds and
 * silently replaced an earlier line is easy to miss in a busy chat.
 */
async function startCompanyReport(
  input: CommandInput,
  query: string,
  typed: string,
): Promise<CommandReply> {
  const reportId = await createReport({
    userId: input.userId,
    query: typed,
    kind: "earnings",
  });

  if (reportId === null) {
    return { chunks: ["Could not start that report. Nothing was changed."] };
  }

  const { after } = await import("next/server");
  const { sendChunks: send, sendMessageWithButtons: sendButtons } = await import(
    "@/lib/telegram/api"
  );

  after(async () => {
    try {
      const outcome = await runReport({
        reportId,
        userId: input.userId,
        query,
      });

      if (!outcome.ok || outcome.document === undefined) {
        await send(input.chatId, [
          `<b>Report failed</b>\n\n${escapeText(outcome.error ?? "Unknown error.")}`,
        ]);
        return;
      }

      const document = outcome.document;
      const QUALITY = {
        verified: "Verified",
        verified_with_warnings: "Verified with warnings",
        incomplete: "Incomplete",
      } as const;

      const lines = [
        `<b>${escapeText(document.title)}</b>`,
        "",
        `Period · ${escapeText(document.period?.label ?? "—")}`,
        `Quality · ${QUALITY[document.quality.level]}`,
        `Sources · ${document.sources.length}`,
        "",
        escapeText(outcome.headline ?? ""),
      ];

      /* The headline figures, so the message is useful without opening
         anything. */
      const scorecard = document.sections.find((section) => section.id === "scorecard");
      const metrics =
        scorecard?.blocks.find((block) => block.kind === "metrics")?.metrics ?? [];
      if (metrics.length > 0) {
        lines.push("");
        for (const metric of metrics.slice(0, 5)) {
          if (metric.raw === null) continue;
          lines.push(
            `${escapeText(metric.label)}: <b>${escapeText(metric.value)}</b>` +
              (metric.change === null || metric.change === undefined
                ? ""
                : ` (${escapeText(metric.change)})`),
          );
        }
      }

      if (document.quality.omissions.length > 0) {
        lines.push("", `<i>${escapeText(document.quality.omissions[0])}</i>`);
      }

      /* The download link is per-user and expires. It is generated here
         rather than stored, so a forwarded message cannot be replayed. */
      const pdf = await signedPdfUrl(reportId, input.userId);
      const base = researchAppUrl();

      await sendButtons(input.chatId, lines.join("\n"), [
        [{ text: "Open report", url: `${base}/research/${reportId}` }],
        ...(pdf === null ? [] : [[{ text: "Download PDF", url: pdf }]]),
      ]);
    } catch (error) {
      console.error("[telegram] report job failed", error);
      await send(input.chatId, [
        "The report failed to generate. Nothing was changed.",
      ]).catch(() => undefined);
    }
  });

  return {
    chunks: [
      `<b>Researching ${escapeText(typed)}…</b>\n\n` +
        "Reading SEC filings and XBRL facts. I will send the report here when " +
        "it is ready — usually a few seconds.",
    ],
  };
}

/** The verified identity, in the shape every tool expects. */
function toolContext(input: CommandInput): ToolContext {
  return {
    userId: input.userId,
    sessionWallet: input.sessionWallet,
    solanaAddress: input.solanaAddress ?? null,
    polymarketAddress: input.polymarketAddress ?? null,
  };
}

/** Already-HTML text, chunked without going through the markdown pass. */
function formatChunks(html: string): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const paragraph of html.split(/\n{2,}/)) {
    const candidate = current.length === 0 ? paragraph : `${current}\n\n${paragraph}`;
    if (candidate.length > 4000) {
      if (current.length > 0) chunks.push(current);
      current = paragraph;
    } else {
      current = candidate;
    }
  }
  if (current.trim().length > 0) chunks.push(current);
  return chunks.length > 0 ? chunks : [html];
}

/* --- linking ------------------------------------------------------------- */

/** A wrong, expired or spent code all give the same answer. */
const LINK_FAILED =
  "That code did not work. Codes expire after ten minutes and can only be " +
  "used once — generate a new one from the dashboard.";

export async function linkChat(options: {
  code: string;
  telegramUserId: number;
  telegramChatId: number;
  telegramUsername: string | null;
}): Promise<string> {
  const code = options.code.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) return LINK_FAILED;

  const db = serviceClient();

  const { data: row, error } = await db
    .from("telegram_link_codes")
    .select("code, user_id, expires_at, consumed_at")
    .eq("code", code)
    .maybeSingle();

  /* One message for every failure mode. Distinguishing "expired" from
     "already used" from "no such code" would confirm which codes exist, and
     the space is only 32^6. */
  if (error || !row) return LINK_FAILED;
  if (row.consumed_at !== null) return LINK_FAILED;
  if (Date.parse(row.expires_at) <= Date.now()) return LINK_FAILED;

  /* Read before the upsert below overwrites it — the only way to tell a
     SWITCH from a fresh link, which matters because a switch is the case
     that used to go wrong silently. See the note on `onConflict` below. */
  const { data: existing } = await db
    .from("telegram_links")
    .select("user_id")
    .eq("telegram_user_id", options.telegramUserId)
    .maybeSingle();

  /* `onConflict: "telegram_user_id"` on purpose: this UPSERTS rather than
     inserts, so redeeming a fresh code from a DIFFERENT account re-points an
     already-linked chat instead of being refused. A code is issued only to
     an authenticated session and is exactly as strong a proof of ownership
     the second time as the first — a chat that already has a link is not a
     reason to trust a valid code any less, and requiring a separate /unlink
     first before a switch would work is one more step to fail to notice.

     This is not a hypothetical: the dispatch that reaches this function used
     to special-case "already linked" as a flat refusal ("already linked,
     use /unlink") for /link, and as silently ignoring the code entirely for
     /start — which is what the web app's own "Connect Telegram" deep link
     sends. Clicking it from a second account while already linked to a
     first therefore looked like nothing happened, and the bot went on
     answering out of the FIRST account's data with no error anywhere. */
  const linked = await db.from("telegram_links").upsert(
    {
      user_id: row.user_id,
      telegram_user_id: options.telegramUserId,
      telegram_chat_id: options.telegramChatId,
      telegram_username: options.telegramUsername,
    },
    { onConflict: "telegram_user_id" },
  );
  if (linked.error) return LINK_FAILED;

  /* Marked consumed only after the link exists, so a failure here leaves the
     code usable rather than burning it on a link that never happened. */
  await db
    .from("telegram_link_codes")
    .update({ consumed_at: new Date().toISOString() })
    .eq("code", code)
    .is("consumed_at", null);

  if (existing !== null && existing !== undefined && existing.user_id !== row.user_id) {
    return "<b>Switched.</b> This chat now answers for a different Elyra account. Ask me anything, or send /help.";
  }

  return "<b>Linked.</b> Ask me anything, or send /help.";
}

async function unlink(telegramUserId: number): Promise<string> {
  await serviceClient()
    .from("telegram_links")
    .delete()
    .eq("telegram_user_id", telegramUserId);

  return "Unlinked. This chat no longer has access to your account.";
}

/* --- dispatch ------------------------------------------------------------ */

/** Replies for a chat that has no linked account. Never reaches runAgent. */
export async function handleUnlinked(options: {
  text: string;
  telegramUserId: number;
  telegramChatId: number;
  telegramUsername: string | null;
}): Promise<string[]> {
  const { command, argument } = parseCommand(options.text);

  if (command === "link") {
    return [
      await linkChat({
        code: argument,
        telegramUserId: options.telegramUserId,
        telegramChatId: options.telegramChatId,
        telegramUsername: options.telegramUsername,
      }),
    ];
  }

  /* /start carries the code when the user arrives via the deep link. */
  if (command === "start" && /^[A-Za-z0-9]{6}$/.test(argument)) {
    return [
      await linkChat({
        code: argument,
        telegramUserId: options.telegramUserId,
        telegramChatId: options.telegramChatId,
        telegramUsername: options.telegramUsername,
      }),
    ];
  }

  return [linkInstructions()];
}

/** Everything a linked chat can ask for. */
export async function handleCommand(input: CommandInput): Promise<CommandReply | string[]> {
  const { command, argument } = parseCommand(input.text);

  switch (command) {
    case "help":
      return [HELP];

    case "start":
      /* Carries a code when this chat opened the web app's own "Connect
         Telegram" deep link — which happens on a SWITCH too: nothing stops
         someone opening it from a second account while a first is still
         linked here, and that used to be silently ignored, landing on this
         same branch and answering [HELP] with no sign the code did nothing. */
      if (/^[A-Za-z0-9]{6}$/.test(argument)) {
        return [
          await linkChat({
            code: argument,
            telegramUserId: input.telegramUserId,
            telegramChatId: input.chatId,
            telegramUsername: input.telegramUsername ?? null,
          }),
        ];
      }
      return [HELP];

    case "unlink":
      return [await unlink(input.telegramUserId)];

    case "link":
      if (argument.length === 0) {
        return [
          "This chat is already linked. Send /link with a fresh code to " +
            "switch it to a different account, or /unlink to disconnect it.",
        ];
      }
      return [
        await linkChat({
          code: argument,
          telegramUserId: input.telegramUserId,
          telegramChatId: input.chatId,
          telegramUsername: input.telegramUsername ?? null,
        }),
      ];

    case "positions":
      return formatChunks(await positionsView(toolContext(input)));

    case "portfolio":
      return formatChunks(await portfolioView(toolContext(input)));

    case "wallet":
      return formatChunks(await walletView(toolContext(input)));

    case "defi":
      return formatChunks(await defiView(toolContext(input)));

    case "markets":
    case "market":
      return formatChunks(
        await marketsView(
          toolContext(input),
          argument.length > 0 ? normaliseSymbol(argument) : null,
        ),
      );

    case "orders":
      return formatChunks(await ordersView(toolContext(input)));

    case "activity":
    case "fills":
      return formatChunks(await activityView(toolContext(input)));

    case "predictions":
    case "prediction": {
      /* Prediction markets are private financial data, so the same §41 gate
         that guards the portfolio applies: chatId equals telegramUserId only
         in a direct message. */
      if (input.chatId !== input.telegramUserId) {
        return ["Prediction positions are only available in a private chat."];
      }
      const view = await predictionHome(toolContext(input));
      return { chunks: formatChunks(view.html), buttons: view.buttons };
    }

    case "backtest": {
      /* Private chat only: results are tied to the caller's account and the
         same gate applies as to any other personal financial surface. */
      if (input.chatId !== input.telegramUserId) {
        return ["Backtests are only available in a private chat."];
      }

      if (argument.trim().length === 0) {
        const menu = backtestMenu();
        return { chunks: formatChunks(menu.html), buttons: menu.buttons };
      }

      const view = await backtestRunView({ userId: input.userId, text: argument });
      return { chunks: formatChunks(view.html), buttons: view.buttons };
    }

    case "recap": {
      const view = await recapView(
        /^equit/i.test(argument) ? "equities" : "crypto",
      );
      return { chunks: formatChunks(view.html), buttons: view.buttons };
    }

    case "signals":
    case "signal": {
      /* Two signal engines share this verb. A prediction request is routed by
         an explicit scope word rather than by guessing from the argument: a
         bare "/signal fed" is ambiguous between a token and a market, and
         answering the wrong one silently is worse than asking. */
      const prediction = /^(?:prediction|pm|poly(?:market)?)\b/i.exec(argument);
      if (prediction !== null) {
        const query = argument.slice(prediction[0].length).trim();
        if (query.length === 0) {
          return [
            "Name the market — for example <code>/signal prediction fed september</code>.",
          ];
        }
        const view = await predictionSignal(toolContext(input), query);
        return { chunks: formatChunks(view.html), buttons: view.buttons };
      }

      const view = await signalsView(
        argument.length > 0 ? normaliseSymbol(argument) : "SOL",
      );
      return { chunks: formatChunks(view.html), buttons: view.buttons };
    }

    case "book":
    case "orderbook": {
      if (argument.trim().length === 0) {
        return ["Name a market — for example <code>/orderbook fed september</code>."];
      }
      const view = await predictionOrderbook(argument.trim());
      return { chunks: formatChunks(view.html), buttons: view.buttons };
    }

    case "basket":
    case "fair": {
      if (argument.trim().length === 0) {
        return ["Name a market — for example <code>/basket fed september</code>."];
      }
      const view = await predictionBasket(argument.trim());
      return { chunks: formatChunks(view.html), buttons: view.buttons };
    }

    case "yield":
    case "yields": {
      const view = await yieldView(
        argument.length > 0 ? normaliseSymbol(argument) : null,
      );
      return { chunks: formatChunks(view.html), buttons: view.buttons };
    }

    case "unlocks":
    case "unlock": {
      const hours = /30d|month/i.test(argument)
        ? 720
        : /24h|today|tomorrow/i.test(argument)
          ? 24
          : 168;
      const token = /^[A-Za-z]{2,10}$/.test(argument.trim())
        ? normaliseSymbol(argument)
        : null;
      const view = await unlocksView(hours, token);
      return { chunks: formatChunks(view.html), buttons: view.buttons };
    }

    case "research": {
      /* One entry point, so the BotFather list stays short. The individual
         commands still work for anyone who knows them. */
      return {
        chunks: [
          [
            "<b>Elyra Research</b>",
            "",
            "Filings, markets, signals, yields and event intelligence.",
            "",
            "<b>/report</b> NVDA — a sourced company report with PDF",
            "<b>/recap</b> — what moved",
            "<b>/signals</b> SOL — evidence-backed observations",
            "<b>/yield</b> — Kamino vault rates",
            "<b>/unlocks</b> — upcoming token unlocks",
          ].join("\n"),
        ],
        buttons: [
          [
            { text: "Recap", callbackData: "rs:recap:crypto" },
            { text: "Yield", callbackData: "rs:yield:all" },
          ],
          [{ text: "Unlocks", callbackData: "rs:unlocks:168" }],
        ],
      };
    }

    case "alerts":
      return [await alertsSummary(input)];

    case "alert":
      return formatChunks(
        await alertView({ userId: input.userId, argument }),
      );

    case "price":
      return formatChunks(
        await priceView(argument.length > 0 ? normaliseSymbol(argument) : ""),
      );

    case "swap": {
      const result = await swapView({
        argument,
        solanaAddress: input.solanaAddress ?? null,
      });

      /* No confirm button, even now that swaps execute. The signature has to
         come from the wallet in the browser, and a Telegram tap authenticates
         a chat account rather than the Elyra account behind it — so the
         button opens Elyra and the confirmation happens where the key is. */
      return {
        chunks: formatChunks(result.html),
        buttons:
          result.action?.readiness === "ready"
            ? [[{ text: "Confirm in Elyra", url: appUrl() }]]
            : undefined,
      };
    }

    case "settings":
      return [
        `<b>Settings</b>\n\nAlerts, memory and connected venues live in Elyra:\n${escapeText(appUrl())}`,
      ];

    case "watch":
    case "watchlist":
      return formatChunks(
        await watchView({ userId: input.userId, argument }),
      );

    default:
      break;
  }

  /* ---- The website's features ----

     Briefing, Events, World markets, Stocks, Scout, Desk, Paper, Automation
     and the rest, each from the same server function its page reads
     (lib/telegram/feature-commands.ts). After the switch, so a command that
     already meant something here keeps its meaning. */
  const feature =
    command === null
      ? null
      : await featureCommand(command, argument, {
          userId: input.userId,
          chatId: input.chatId,
          telegramUserId: input.telegramUserId,
          context: toolContext(input),
        });
  if (feature !== null) return { chunks: formatChunks(feature.html), buttons: feature.buttons };

  /* ---- Company research ----

     Runs in the background and updates one message. A full report is several
     SEC round trips plus a PDF render — far longer than Telegram's webhook
     patience, and a webhook that does not answer fast gets retried, which
     would generate the report twice. */
  if (command === "report") {
    const argument2 = argument.trim();
    if (argument2.length === 0) {
      return [
        "<b>Company research</b>\n\n" +
          "<code>/report NVDA</code> — latest earnings\n" +
          "<code>/report MSFT 10-K</code> — annual report\n\n" +
          "Built from SEC filings and XBRL. Takes a few seconds.",
      ];
    }

    /* The old tool-loop `/report <symbol>` wrote a market note about a crypto
       asset. A crypto symbol still means that; a company means the new
       pipeline. Routed on what the parser actually recognised. */
    const task = parseResearchIntent(`${argument2} report`);
    if (task.subject.kind === "registrant") {
      return startCompanyReport(input, task.subject.query, argument2);
    }
  }

  /* ---- Everything else goes to the agent ----

     `/report` keeps the old tool-loop agent: it is a market write-up about a
     symbol, needs the tool registry, and is not a question about the
     operator's own capital.

     Everything else — plain language, and `/ask` — goes to the SAME
     Personalized runtime the dashboard uses. That is the unification: one
     context builder, one orchestrator, one memory table, one conversation
     store. A limit saved on the web applies here, and "what changed since
     then?" works across the two because they share a transcript. */

  if (command === "report") {
    const question = reportPrompt(
      argument.length > 0 ? normaliseSymbol(argument) : null,
    );
    const conversationId = await ensureConversation({
      userId: input.userId,
      surface: "telegram",
      telegramChatId: input.chatId,
    });
    try {
      const { reply } = await runAgent({
        userId: input.userId,
        conversationId,
        message: question,
        surface: "telegram",
        sessionWallet: input.sessionWallet,
        solanaAddress: input.solanaAddress ?? null,
      });
      return formatForTelegram(reply);
    } catch (error) {
      if (error instanceof UsageLimitError) return [escapeText(error.message)];
      throw error;
    }
  }

  const question = command === "ask" ? argument : input.text.trim();
  if (question.length === 0) {
    return ["Ask me something — or send /help for what I can do."];
  }

  const reply = await answerFromTelegram({
    userId: input.userId,
    chatId: input.chatId,
    message: question,
    solanaAddress: input.solanaAddress ?? null,
    sessionWallet: input.sessionWallet,
    /* Equal in a private chat, different in a group — Telegram's own shape,
       so no extra lookup is needed to enforce §41. */
    isPrivateChat: input.chatId === input.telegramUserId,
  });

  /* A prepared action gets a button carrying an OPAQUE handle. The amounts
     live in the stored row, not in the 64 bytes Telegram hands back — see
     lib/telegram/actions.ts for why that distinction is the whole design.

     Only a `ready` action gets one. Offering a button for something nothing
     can execute is a promise the product cannot keep. */
  if (reply.preparedAction !== undefined && reply.preparedAction.readiness === "ready") {
    const stored = await storePreparedAction({
      userId: input.userId,
      action: reply.preparedAction,
      surface: "telegram",
    });

    /* No button at all when the store is unreachable. A button that cannot
       resolve is worse than none, because the user waits for it. */
    if (stored !== null) {
      return {
        chunks: [reply.html],
        buttons: [[{ text: "Review in Elyra", callbackData: callbackDataFor(stored.token) }]],
      };
    }
  }

  return { chunks: [reply.html] };
}

/**
 * Runs a command and sends the reply, with the typing indicator held open.
 *
 * Buttons ride on the LAST chunk. Attaching them to the first would leave the
 * keyboard scrolled off screen above the text it applies to.
 */
export async function respond(
  chatId: number,
  produce: () => Promise<string[] | CommandReply>,
): Promise<void> {
  const stopTyping = startTypingHeartbeat(chatId);
  try {
    const produced = await produce();
    const reply: CommandReply = Array.isArray(produced)
      ? { chunks: produced }
      : produced;

    const buttons = reply.buttons ?? [];
    if (buttons.length === 0) {
      await sendChunks(chatId, reply.chunks);
      return;
    }

    const last = reply.chunks.length - 1;
    for (let index = 0; index < reply.chunks.length; index += 1) {
      if (index === last) {
        await sendMessageWithButtons(chatId, reply.chunks[index], buttons);
      } else {
        await sendMessage(chatId, reply.chunks[index]);
      }
    }
  } catch (error) {
    console.error("[telegram] command failed", error);
    await sendChunks(chatId, [
      "Something went wrong handling that. Nothing was changed.",
    ]).catch(() => undefined);
  } finally {
    stopTyping();
  }
}

/* ---------------------------------------------------------------------------
   Callback queries — a tapped button
--------------------------------------------------------------------------- */

/**
 * Handles a tap on an inline button.
 *
 * The ONLY thing a tap can do is acknowledge. Telegram authenticates a chat
 * account; it does not establish custody of a wallet, and an inline button is
 * not a consent mechanism for moving money. So this resolves the opaque token
 * against the caller's own rows, records that they asked to proceed, and
 * hands back a link to a surface that can actually verify them.
 *
 * `userId` is resolved by the webhook from `from.id`. It is passed in rather
 * than read from the callback payload, and it scopes the lookup: a token that
 * leaked out of one chat does not resolve in another.
 */
export async function handleCallback(input: {
  userId: string;
  data: string;
  sessionWallet?: string | null;
  solanaAddress?: string | null;
  polymarketAddress?: string | null;
}): Promise<string | CommandReply> {
  /* Prediction navigation is read-only and owns the `pm:` prefix. Routed
     before the prepared-action path so a browse tap never touches the action
     store. */
  /* Research navigation is read-only and public data — no identity needed
     beyond the linked account the webhook already resolved. */
  if (isBacktestCallback(input.data)) {
    const view = await handleBacktestCallback(input.userId, input.data);
    return { chunks: formatChunks(view.html), buttons: view.buttons };
  }

  if (isResearchCallback(input.data)) {
    const view = await handleResearchCallback(input.data);
    return { chunks: formatChunks(view.html), buttons: view.buttons };
  }

  /* The two prefixes are disjoint — "pm:" carries its colon, so "pms:" does
     not match it — but the more specific one is still checked first, so that
     a future "pm" prefix cannot silently swallow these. */
  if (isSignalCallback(input.data)) {
    const view = await handleSignalCallback(
      {
        userId: input.userId,
        sessionWallet: input.sessionWallet ?? null,
        solanaAddress: input.solanaAddress ?? null,
        polymarketAddress: input.polymarketAddress ?? null,
      },
      input.data,
    );
    return { chunks: formatChunks(view.html), buttons: view.buttons };
  }

  if (isPredictionCallback(input.data)) {
    const view = await handlePredictionCallback(
      {
        userId: input.userId,
        sessionWallet: input.sessionWallet ?? null,
        solanaAddress: input.solanaAddress ?? null,
        polymarketAddress: input.polymarketAddress ?? null,
      },
      input.data,
    );
    return { chunks: formatChunks(view.html), buttons: view.buttons };
  }

  const token = tokenFromCallback(input.data);
  if (token === null) {
    return "That button is no longer valid. Ask again for a fresh preview.";
  }

  const record = await resolvePreparedAction(token, input.userId);

  if (record === null) {
    /* Same answer for "no such token" and "someone else's token". Telling the
       two apart would confirm which handles exist. */
    return "That action is no longer available. Ask again for a fresh preview.";
  }

  if (record.status === "expired") {
    return (
      "<b>That preview has expired.</b>\n\nPrices and balances move, so a " +
      "prepared action is only good for a few minutes. Ask again and I will " +
      "re-read your positions."
    );
  }

  if (record.status !== "prepared") {
    /* Idempotent: a double tap, or Telegram redelivering the callback, says
       the same thing rather than acknowledging twice. */
    return `Already noted. Open Elyra to confirm it: ${escapeText(appUrl())}`;
  }

  await acknowledgePreparedAction(token, input.userId);

  return [
    `<b>Noted — ${escapeText(record.action.summary)}</b>`,
    "",
    "Nothing has been sent. Confirming a transaction needs your wallet, which",
    "Telegram cannot authorise — a chat account is not a signature.",
    "",
    `Open Elyra to confirm: ${escapeText(appUrl())}`,
  ].join("\n");
}
