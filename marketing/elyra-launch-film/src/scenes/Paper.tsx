import React from "react";
import { Sequence } from "remotion";
import cues from "../cues.json";
import { Backdrop } from "../components/Backdrop";
import { Mark, Redact, Shot } from "../components/Shot";
import { Title } from "../components/Type";
import { clampCam, webCam } from "../lib/cam";
import { camAt, k, mix, prog, type CamKey } from "../lib/motion";
import { GEO, PAPER_GEO, TAKE, WEB } from "../shots";
import { type Layout } from "../theme";

/* ---------------------------------------------------------------------------
   700–1200 · Test it on paper.

   700–790   Strategies beside the chart: the library's first strategy, its
             market set to SOLUSDT, Run backtest; the take is retimed so its
             own result lands on `backtestResult`.
   790–850   The result card as a window over the forest, readable: "SOLUSDT
             · 1d · last 365 days", Return −15.3% against buy-and-hold −46.7%,
             one trade and the app's own "too few trades" warning.
   850–930   The header's account switch, one click: Live → Paper, landing on
             `paperClick` (the frame the take's switch shows Paper), and the
             paper band arriving under the header. The wallet chip is blurred.
   930–1200  The chart's Trade button; the ticket on the paper account,
             ready, with its size, its take-profit and its stop-loss; held.
             Nothing is placed.
--------------------------------------------------------------------------- */

const FPS = 60;
const BT_CLICK = cues.backtest + 18;
const TK_CLICK = cues.tradeClick;
const TK_STILL = cues.ticketReady;

export const Paper: React.FC<{ L: Layout; f: number }> = ({ L, f }) => {
  if (f < cues.backtest || f >= cues.portfolio) return null;
  const wide = L.id === "wide";
  const full = { x: 0, y: 0, w: L.W, h: L.H };
  const R = PAPER_GEO;

  // the backtest take, retimed so its click and result land on the film's frames
  const btRate = (TAKE.backtest.result - TAKE.backtest.click) / ((cues.backtestResult - BT_CLICK) / FPS);
  const btKeys: CamKey[] = wide
    ? [k(cues.backtest, 760, 600, 1.22), k(cues.backtestResult - 6, 560, 640, 1.55, "io"), k(790, 480, 680, 1.85, "land")]
    : [k(cues.backtest, 300, 560, 2.2), k(790, 290, 640, 2.45, "land")];
  const btCam = clampCam(camAt(btKeys, f), full);

  // the result card, a window over the forest
  const cardZ = wide ? 1.9 : 2.6;
  const cardWin = wide ? { x: 960 - 360, y: 40, w: 720, h: 1000 } : { x: 60, y: 260, w: 960, h: 1340 };
  const cardKeys: CamKey[] = [k(790, 284, 626, cardZ * 0.96), k(cues.ticket, 284, 640, cardZ, "lin")];
  const cardCam = camAt(cardKeys, f);
  const cardIn = prog(f, 790, 804, "land");

  // the switch
  // wide enough that the band the switch brings (Virtual funds · No real money at risk) reads as the change
  const swKeys: CamKey[] = wide
    ? [k(cues.ticket, 1060, 340, 1.5), k(cues.paperClick + 30, 1110, 330, 1.68, "land")]
    : [k(cues.ticket, 1330, 380, 2.2), k(cues.paperClick + 30, 1360, 360, 2.4, "land")];
  const swCam = clampCam(camAt(swKeys, f), full);

  // the ticket, right of centre so the line has the left
  const tkKeys: CamKey[] = wide
    ? [k(TK_CLICK, 1180, 260, 1.6), k(TK_STILL, 760, 540, 1.32, "land"), k(cues.ticketReady + 60, 790, 420, 1.62, "io"), k(cues.portfolio, 800, 412, 1.7, "lin")]
    : [k(TK_CLICK, 1180, 300, 2.0), k(TK_STILL, 960, 479, 1.6, "land"), k(cues.ticketReady + 60, 960, 420, 1.8, "io"), k(cues.portfolio, 960, 414, 1.86, "lin")];
  const tkCam = clampCam(camAt(tkKeys, f), full);

  return (
    <>
      {f < 790 && (
        <Sequence from={cues.backtest} durationInFrames={790 - cues.backtest} layout="none">
          <Shot source={WEB.backtest1x} cam={webCam(WEB.backtest1x, btCam)} box={full} startFrom={(TAKE.backtest.click - ((BT_CLICK - cues.backtest) / FPS) * btRate) * FPS} rate={btRate} />
        </Sequence>
      )}
      {f >= 790 && f < cues.ticket && (
        <>
          <Backdrop W={L.W} H={L.H} />
          <div style={{ position: "absolute", inset: 0, opacity: cardIn, transform: `scale(${mix(0.97, 1, cardIn)})` }}>
            <Shot source={WEB.backtest} cam={webCam(WEB.backtest, cardCam)} box={cardWin} radius={16} border shadow={1}>
              <Mark cam={cardCam} box={cardWin} region={R.resultHead} t={prog(f, 798, 814, "land")} pad={8} />
              <Mark cam={cardCam} box={cardWin} region={R.resultStats} t={prog(f, 812, 828, "land")} pad={6} />
            </Shot>
          </div>
        </>
      )}
      {f >= cues.ticket && f < TK_CLICK && (
        <Sequence from={cues.ticket} durationInFrames={TK_CLICK - cues.ticket} layout="none">
          <Shot source={WEB.paperSwitch1x} cam={webCam(WEB.paperSwitch1x, swCam)} box={full} startFrom={(TAKE.paperSwitch.flip - (cues.paperClick - cues.ticket) / FPS) * FPS}>
            <Redact cam={swCam} box={full} regions={[GEO.walletChip]} />
          </Shot>
        </Sequence>
      )}
      {f >= TK_CLICK && f < TK_STILL && (
        <Sequence from={TK_CLICK} durationInFrames={TK_STILL - TK_CLICK} layout="none">
          <Shot source={WEB.ticket1x} cam={webCam(WEB.ticket1x, tkCam)} box={full} startFrom={(TAKE.ticket.click - 0.05) * FPS}>
            <Redact cam={tkCam} box={full} regions={[GEO.walletChip]} />
          </Shot>
        </Sequence>
      )}
      {f >= TK_STILL && (
        <Shot source={WEB.ticket} cam={webCam(WEB.ticket, tkCam)} box={full}>
          <Mark cam={tkCam} box={full} region={R.paperBadge} t={prog(f, cues.ticketReady + 6, cues.ticketReady + 22, "land")} pad={6} />
          <Mark cam={tkCam} box={full} region={R.risk} t={prog(f, cues.ticketReady + 40, cues.ticketReady + 58, "land")} pad={6} />
          <Redact cam={tkCam} box={full} regions={[GEO.walletChip]} />
        </Shot>
      )}
      <Title
        text="Test it on paper."
        f={f}
        inAt={cues.ticketReady + 10}
        outAt={cues.portfolio - 14}
        x={wide ? 104 : 84}
        y={wide ? 400 : 150}
        size={wide ? 92 : 96}
        maxWidth={wide ? 560 : 920}
      />
    </>
  );
};
