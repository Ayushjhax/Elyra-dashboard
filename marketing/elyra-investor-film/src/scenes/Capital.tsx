import React from "react";
import cues from "../cues.json";
import { Accent, ACCOUNT_CHIP, ChapterTag, GroundFill, Split } from "../components/Layout";
import { Redact, Shot, type Region } from "../components/Shot";
import { webCam } from "../lib/cam";
import { camAt, k, mix, prog } from "../lib/motion";
import { R, REG, WEB } from "../shots";

/* ---------------------------------------------------------------------------
   1344–1728 · Capital and wallets (forest ground).

     1344  the Portfolio (six networks, holdings)
     1392  venues, and positions across spot, perps, prediction and DeFi
     1440  activity
     1488  Capital Intelligence, answering with the account as context
     1536  an Intelligent Portfolio's published weights
     1584  a swap quoted and waiting for review, never signed
     1632  Hero 3: the Capital Accounts page's pieces line up on the beat, then
           1680 the whole ledger behind them, the camera settling on the
           allocation
--------------------------------------------------------------------------- */

const K = cues.capital;
const END = cues.strategy.rule;
const TAG = "Capital & wallets";
const AREA = { x: 96, y: 160, w: 1728, h: 840 };

export const Capital: React.FC<{ f: number }> = ({ f }) => {
  if (f < K.holdings || f >= END) return null;
  return (
    <>
      <GroundFill ground="forest" />

      <Split f={f} from={K.holdings} to={K.venues} ground="forest" kind="one" area={AREA}
        panes={[{ take: WEB.portfolio, region: R(96, 250, 380, 530), label: "Portfolio · six networks", redact: [ACCOUNT_CHIP], push: 1.05 }]} />

      <Split f={f} from={K.venues} to={K.activity} ground="forest" kind="stack" area={AREA} gap={64} stagger={6}
        panes={[
          { take: WEB.assets, region: R(84, 424, 1360, 205), label: "Venues" },
          { take: WEB.workspace, region: REG.tradingActivity, label: "Positions · spot, perps, prediction, DeFi" },
        ]} />

      <Split f={f} from={K.activity} to={K.ci} ground="forest" kind="one" area={AREA}
        panes={[{ take: WEB.assetsActivity, region: R(84, 640, 960, 330), label: "Activity", push: 1.04 }]} />

      <Split f={f} from={K.ci} to={K.invest} ground="forest" kind="row" area={AREA} gap={40} stagger={8}
        panes={[
          { take: WEB.capital, region: R(390, 230, 840, 420), label: "Capital Intelligence" },
          { take: WEB.capital, region: R(1550, 156, 340, 640), label: "Account context", redact: [R(1590, 806, 140, 22)] },
        ]} />

      <Split f={f} from={K.invest} to={K.swap} ground="forest" kind="row" area={AREA} gap={48} stagger={8}
        panes={[
          { take: WEB.invest, region: R(96, 250, 380, 575), label: "Intelligent Portfolios" },
          { take: WEB.investPortfolio, region: REG.investAllocation, label: "Target allocation", accent: REG.investBar, accentAt: 10 },
        ]} />

      <Split f={f} from={K.swap} to={K.hero} ground="forest" kind="one" area={AREA}
        panes={[{ take: WEB.swap, region: REG.swapDialog, label: "Swap · review, then sign in your wallet", accent: R(1072, 754, 92, 30), accentAt: 10, push: 1.04 }]} />

      {f >= K.hero && <Ledger f={f} />}

      <ChapterTag text={TAG} ground="forest" t={f - K.holdings} />
    </>
  );
};

/* The Capital Accounts page's four parts, in page coordinates. */
const PARTS: { r: Region; from: { dx: number; dy: number; s: number } }[] = [
  { r: REG.assetsEquity, from: { dx: -140, dy: -60, s: 1.12 } },
  { r: REG.assetsAllocation, from: { dx: 160, dy: -70, s: 1.14 } },
  { r: REG.assetsVenues, from: { dx: -120, dy: 80, s: 1.1 } },
  { r: REG.assetsHoldings, from: { dx: 140, dy: 120, s: 1.1 } },
];

/**
 * 1632–1728 · Hero 3. The page is framed whole at 0.9× on the ground; its
 * four parts arrive one per half-beat and lock into their true places. On
 * 1680 the rest of the page appears behind them (the full ledger) and the
 * camera moves in on the allocation.
 */
const Ledger: React.FC<{ f: number }> = ({ f }) => {
  const H = K.hero;
  const reveal = prog(f, K.ledger, K.ledger + 6, "out");
  const keys = [k(H, 960, 540, 0.9), k(K.ledger, 960, 540, 0.9), k(K.ledger + 40, 1250, 330, 1.42, "land"), k(END, 1262, 326, 1.48, "lin")];
  const cam = camAt(keys, f);
  const W = { x: 0, y: 0, w: 1920, h: 1080 };
  const at = (x: number, y: number) => ({ x: 960 + (x - cam.x) * cam.s, y: 540 + (y - cam.y) * cam.s });
  return (
    <>
      <GroundFill ground="forest" />
      {reveal > 0 && (
        <div style={{ position: "absolute", inset: 0, opacity: reveal }}>
          <Shot source={WEB.assets} cam={webCam(WEB.assets, cam)} box={W}>
            <Redact cam={cam} box={W} regions={[ACCOUNT_CHIP]} />
            <Accent cam={cam} box={W} region={REG.assetsAllocation} t={prog(f, K.ledger + 22, K.ledger + 32, "land")} pad={8} />
          </Shot>
        </div>
      )}
      {reveal < 1 &&
        PARTS.map((p, i) => {
          const enter = H + i * 12;
          if (f < enter) return null;
          const t = prog(f, enter, enter + 14, "land");
          const s = cam.s * mix(p.from.s, 1, t);
          const tl = at(p.r.x, p.r.y);
          const w = p.r.w * s, h = p.r.h * s;
          const cx = tl.x + (p.r.w * cam.s) / 2 + p.from.dx * (1 - t);
          const cy = tl.y + (p.r.h * cam.s) / 2 + p.from.dy * (1 - t);
          const local = { x: 0, y: 0, w, h };
          const pc = { x: p.r.x + p.r.w / 2, y: p.r.y + p.r.h / 2, s };
          return (
            <div key={i} style={{ position: "absolute", left: cx - w / 2, top: cy - h / 2, width: w, height: h, opacity: prog(f, enter - 2, enter + 4, "out") }}>
              <Shot source={WEB.assets} cam={webCam(WEB.assets, pc)} box={local} radius={10 * (1 - t) + 2} border shadow={0.8 * (1 - t)} />
            </div>
          );
        })}
    </>
  );
};
