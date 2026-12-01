import React from "react";
import cues from "../cues.json";
import { Accent, ACCOUNT_CHIP, GroundFill } from "../components/Layout";
import { Redact, Shot } from "../components/Shot";
import { Title } from "../components/Type";
import { webCam } from "../lib/cam";
import { camAt, k, mix, prog } from "../lib/motion";
import { REG, WEB, R, type Take } from "../shots";
import { C } from "../theme";

/* ---------------------------------------------------------------------------
   0–288 · Cold open. Four products, four visible actions, one per beat, cut
   on dry transients; the fourth opens out into the whole terminal and the
   proposition settles under it.

     0    a source chip snaps into focus      Ask Elyra's "Sources · Pyth …"
     24   a strategy rule changes             EMA 20 → EMA 9 (Strategies)
     48   the Desk's votes converge           "46.8% · members 3 points apart"
     72   a fund limit lands                  "Halt at drawdown 15%" (a draft)
     96   that crop opens into the workspace, and the title rises at 144
--------------------------------------------------------------------------- */

const [C0, C1, C2, C3] = cues.cold;
const OPEN = cues.openWorkspace;
const TITLE = cues.title;
const END = cues.ask.layout;

/** One full-frame still under a camera, with the account chip blurred. */
const Frame: React.FC<{ take: Take; cam: { x: number; y: number; s: number }; blur?: number; children?: React.ReactNode }> = ({ take, cam, blur = 0, children }) => {
  const box = { x: 0, y: 0, w: 1920, h: 1080 };
  return (
    <div style={{ position: "absolute", inset: 0, filter: blur > 0.05 ? `blur(${blur}px)` : undefined }}>
      <Shot source={take} cam={webCam(take, cam)} box={box}>
        <Redact cam={cam} box={box} regions={[ACCOUNT_CHIP]} />
        {children}
      </Shot>
    </div>
  );
};

export const ColdOpen: React.FC<{ f: number }> = ({ f }) => {
  if (f >= END) return null;
  const box = { w: 1920, h: 1080 };

  // 0 · the source chip: a focus pull onto Ask's sources line, Pyth marked
  if (f < C1) {
    const t = f - C0;
    const cam = { x: REG.askSources.x + 150, y: REG.askSources.y + 11, s: mix(4.4, 3.7, prog(t, 0, 9, "land")) };
    return (
      <Frame take={WEB.askAnswer} cam={cam} blur={mix(14, 0, prog(t, 0, 6, "out"))}>
        <Accent cam={cam} box={box} region={REG.askPyth} t={prog(t, 5, 12, "land")} pad={6} />
      </Frame>
    );
  }

  // 24 · the rule: "Period (bars)" 20 → 9 on the half-beat
  if (f < C2) {
    const t = f - C1;
    const after = t >= 12;
    const cam = { x: 300, y: 762, s: mix(3.25, 3.05, prog(t, 0, 24, "out")) };
    return (
      <Frame take={after ? WEB.ruleAfter : WEB.ruleBefore} cam={cam}>
        {after && <Accent cam={cam} box={box} region={REG.ruleField} t={prog(t, 12, 18, "land")} pad={6} />}
      </Frame>
    );
  }

  // 48 · the Desk: its pooled vote, members three points apart
  if (f < C3) {
    const t = f - C2;
    const cam = { x: 284, y: 752, s: mix(3.3, 3.0, prog(t, 0, 24, "out")) };
    return (
      <Frame take={WEB.desk} cam={cam}>
        <Accent cam={cam} box={box} region={R(116, 716, 150, 44)} t={prog(t, 4, 11, "land")} pad={6} />
      </Frame>
    );
  }

  // 72 · the fund limit lands (thrown in from the right), then 96 · the crop
  // opens into the full workspace, and 144 · the terminal makes room for the line
  const t = f - C3;
  const target = { x: REG.fundDrawdown.x + REG.fundDrawdown.w / 2, y: REG.fundDrawdown.y + REG.fundDrawdown.h / 2 };
  const keys = [
    k(C3, target.x + 120, target.y, 4.4),
    k(C3 + 9, target.x, target.y, 4.0, "land"),
    k(OPEN, target.x, target.y, 3.85, "lin"),
    k(OPEN + 40, 960, 540, 1.0, "io"),
  ];
  const cam = camAt(keys, f);
  const lift = prog(f, TITLE - 4, TITLE + 26, "land");
  const scale = mix(1, 0.6, lift);
  const y = mix(0, -150, lift);
  return (
    <>
      <GroundFill ground="forest" />
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `translateY(${y}px) scale(${scale})`,
          transformOrigin: "50% 50%",
          borderRadius: 14 * lift / scale,
          overflow: "hidden",
          boxShadow: lift > 0 ? `0 30px 80px rgba(0,0,0,${0.55 * lift})` : undefined,
          outline: lift > 0 ? `1px solid ${C.border}` : undefined,
        }}
      >
        <Frame take={WEB.fundLimits} cam={cam}>
          <Accent cam={cam} box={box} region={REG.fundDrawdown} t={prog(t, 6, 12, "land") * (1 - prog(f, OPEN + 6, OPEN + 16, "lin"))} pad={6} />
        </Frame>
      </div>
      <Title text="Elyra. The AI trading terminal." f={f} inAt={TITLE + 6} x={960} y={846} size={86} align="center" maxWidth={1700} stagger={3} />
    </>
  );
};
