import React from "react";
import cues from "../cues.json";
import { Accent, ChapterTag, coverRegion, GroundFill, Split } from "../components/Layout";
import { Redact, Shot, type Region } from "../components/Shot";
import { webCam } from "../lib/cam";
import { mix, prog } from "../lib/motion";
import { R, REG, WEB, type Take } from "../shots";
import { C } from "../theme";

/* ---------------------------------------------------------------------------
   2880–3360 · Forecasts, competition and reach (forest ground).

     2880  the Desk: its pooled vote and the chair's memo, beside the members
           (2880), the scoreboard (2928) and the forecast rows (2952)
     2976  Arena, building one beat at a time: calls, 3024 the puzzle,
           3072 leagues
     3120  the workspace in Simplified Chinese · 3168 the Telegram Mini App
           (outside Telegram it asks to be opened from the bot) · 3192
           referrals (no code on screen) · 3216 Events
     3240  every family at once, full screen
     3324  the centre panel turns to its edge; 3348 the low end cuts and the
           edge holds alone until the handset at 3360
--------------------------------------------------------------------------- */

const X = cues.reach;
const END = cues.mobile.reveal;
const TAG = "Forecasts, Arena & reach";
const AREA = { x: 96, y: 160, w: 1728, h: 840 };

export const Reach: React.FC<{ f: number }> = ({ f }) => {
  if (f < X.desk || f >= END) return null;
  const memo = { take: WEB.desk, region: REG.deskMemo, label: "The Desk · vote and memo", accent: R(116, 716, 150, 44), accentAt: 10, push: 1 };
  return (
    <>
      <GroundFill ground="forest" />

      <Split f={f} from={X.desk} to={X.desk + 48} ground="forest" kind="row" area={AREA} gap={48} stagger={8}
        panes={[memo, { take: WEB.deskMembers, region: REG.deskMembers, label: "Members · seats from several labs" }]} />
      <Split f={f} from={X.desk + 48} to={X.desk + 72} ground="forest" kind="row" area={AREA} gap={48} enter="cut"
        panes={[{ ...memo, enterAt: -48, accentAt: -38 }, { take: WEB.deskScore, region: REG.deskScore, label: "Scoreboard · scored at settlement", enterAt: 0 }]} />
      <Split f={f} from={X.desk + 72} to={X.calls} ground="forest" kind="row" area={AREA} gap={48} enter="cut"
        panes={[{ ...memo, enterAt: -72, accentAt: -62 }, { take: WEB.deskScore, region: REG.deskEarlier, label: "Forecasts on record", enterAt: 0 }]} />

      <Split f={f} from={X.calls} to={X.zh} ground="forest" kind="row" area={AREA} gap={48}
        panes={[
          { take: WEB.arenaCalls, region: R(96, 720, 375, 300), label: "Arena · calls", enterAt: 0 },
          { take: WEB.arenaPuzzle, region: REG.arenaPuzzle, label: "Puzzle", enterAt: X.puzzle - X.calls },
          { take: WEB.arenaLeague, region: REG.arenaLeague, label: "Leagues", enterAt: X.league - X.calls },
        ]} />

      <Split f={f} from={X.zh} to={X.telegram} ground="forest" kind="one" area={AREA}
        panes={[{ take: WEB.workspaceZh, region: R(84, 0, 1000, 330), label: "Simplified Chinese", push: 1.04 }]} />
      <Split f={f} from={X.telegram} to={X.referrals} ground="forest" kind="one" area={{ x: 160, y: 260, w: 1600, h: 560 }} maxS={4.3} enter="cut"
        panes={[{ take: WEB.telegram, region: R(0, 0, 390, 120), label: "Telegram Mini App" }]} />
      <Split f={f} from={X.referrals} to={X.events} ground="forest" kind="one" area={{ x: 300, y: 220, w: 1320, h: 700 }} enter="cut"
        panes={[{ take: WEB.referrals, region: R(1110, 250, 650, 320), label: "Referrals" }]} />
      <Split f={f} from={X.events} to={X.impact} ground="forest" kind="one" area={AREA} enter="cut"
        panes={[{ take: WEB.events, region: REG.eventsPost, label: "Events" }]} />

      {f >= X.impact && <Impact f={f} />}

      {f < X.impact && <ChapterTag text={TAG} ground="forest" t={f - X.desk} />}
    </>
  );
};

/* The nine panels of the full-screen impact, row by row. */
const MOSAIC: { take: Take; r: Region; redact?: Region[] }[] = [
  { take: WEB.workspace, r: R(338, 178, 1066, 596) },
  { take: WEB.askAnswer, r: REG.askStatement },
  { take: WEB.report, r: R(84, 300, 1100, 240) },
  { take: WEB.scoutClaim, r: R(108, 476, 352, 140) },
  { take: WEB.assets, r: REG.assetsAllocation },
  { take: WEB.designResult, r: R(110, 400, 352, 197) },
  { take: WEB.ticket, r: R(736, 420, 456, 255) },
  { take: WEB.mandate, r: R(108, 625, 352, 190), redact: [REG.mandateKey] },
  { take: WEB.desk, r: R(100, 575, 370, 230) },
];

/**
 * 3240–3360. The nine land together on the impact; on 3324 the outer eight
 * fly off and the centre one (the capital allocation) grows to the
 * handset's height while turning to its edge; from 3348 only that edge is
 * left, a lit line in the dark, until the handset takes its place.
 */
const Impact: React.FC<{ f: number }> = ({ f }) => {
  const gap = 10;
  const cw = (1920 - gap * 2) / 3, ch = (1080 - gap * 2) / 3;
  const land = prog(f, X.impact, X.impact + 8, "land");
  const push = mix(1, 1.035, prog(f, X.impact, X.edge, "lin"));
  const turn = prog(f, X.edge, X.lowCut, "in");
  const fly = prog(f, X.edge, X.edge + 16, "in");
  const edgeLine = f >= X.lowCut;
  return (
    <>
      <GroundFill ground="forest" />
      {!edgeLine && (
        <div style={{ position: "absolute", inset: 0, transform: `scale(${push})`, perspective: 2200 }}>
          {MOSAIC.map((m, i) => {
            const col = i % 3, row = Math.floor(i / 3);
            const centre = i === 4;
            const box = { x: col * (cw + gap), y: row * (ch + gap), w: cw, h: ch };
            const region = coverRegion(m.r, box);
            const cam = { x: region.x + region.w / 2, y: region.y + region.h / 2, s: box.w / region.w };
            const local = { x: 0, y: 0, w: box.w, h: box.h };
            const stagger = [0, 2, 4, 2, 0, 2, 4, 2, 0][i];
            const a = f < X.impact + stagger ? 0 : prog(f, X.impact + stagger - 2, X.impact + stagger + 6, "land");
            // the outer eight leave outward; the centre turns to its edge and grows to full height
            const dirX = (col - 1) * 1, dirY = (row - 1) * 1;
            const out = centre ? 0 : fly;
            const grow = centre ? mix(1, 904 / ch, turn) : 1;
            const rot = centre ? mix(0, 89.5, turn) : 0;
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: box.x,
                  top: box.y,
                  width: box.w,
                  height: box.h,
                  opacity: (a * (1 - out)) * (centre ? 1 : 1),
                  transform: `translate(${dirX * 420 * out}px, ${dirY * 300 * out}px) scale(${mix(1.06, 1, land) * grow}) rotateY(${rot}deg)`,
                  transformOrigin: "50% 50%",
                }}
              >
                <Shot source={m.take} cam={webCam(m.take, cam)} box={local} radius={8} border>
                  {m.redact && <Redact cam={cam} box={local} regions={m.redact} />}
                  {centre && <Accent cam={cam} box={local} region={REG.assetsRing} t={prog(f, X.impact + 10, X.impact + 18, "land") * (1 - turn)} pad={6} />}
                </Shot>
              </div>
            );
          })}
        </div>
      )}
      {edgeLine && <div style={{ position: "absolute", left: 960 - 2, top: 88, width: 4, height: 904, borderRadius: 2, background: C.ivory, opacity: 0.9 }} />}
    </>
  );
};
