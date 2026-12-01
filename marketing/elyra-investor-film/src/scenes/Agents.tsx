import React from "react";
import cues from "../cues.json";
import { ChapterTag, GroundFill, PaneLabel, Split, type Box } from "../components/Layout";
import { Redact, Shot, type Region } from "../components/Shot";
import { webCam } from "../lib/cam";
import { mix, prog } from "../lib/motion";
import { R, REG, WEB, type Take } from "../shots";
import { C, F, GROUND } from "../theme";

/* ---------------------------------------------------------------------------
   2304–2880 · AI funds and agent rails (deep forest ground).

     2304  a fund's charter (a draft, never launched)
     2352  its risk limits, and "Launch on paper": every fund starts on paper
     2400  an agent key: MCP, read-only, its value never on screen
     2472  Agents: permissions and requests
     2544  a mandate, filled in and not granted
     2616  the request queue and the agents' activity (both empty: nothing
           was ever asked)
     2688  Hero 5: Mandate · Limit · Review on three consecutive beats, then
           2784 the line every one of them ends in: you sign in your own wallet
--------------------------------------------------------------------------- */

const G = cues.agents;
const END = cues.reach.desk;
const TAG = "AI funds & agent rails";
const AREA = { x: 96, y: 160, w: 1728, h: 840 };

export const Agents: React.FC<{ f: number }> = ({ f }) => {
  if (f < G.charter || f >= END) return null;
  return (
    <>
      <GroundFill ground="deep" />

      <Split f={f} from={G.charter} to={G.limits} ground="deep" kind="one" area={AREA}
        panes={[{ take: WEB.fundCharter, region: R(96, 300, 375, 380), label: "AI funds · a charter, in draft", push: 1.04 }]} />

      <Split f={f} from={G.limits} to={G.key} ground="deep" kind="row" area={AREA} gap={48} stagger={8}
        panes={[
          { take: WEB.fundLimits, region: R(100, 410, 370, 380), label: "Risk limits", accent: REG.fundDrawdown, accentAt: 8 },
          { take: WEB.fundLimits, region: R(100, 800, 370, 255), label: "Paper capital · launch on paper", accent: REG.fundLaunch, accentAt: 12 },
        ]} />

      <Split f={f} from={G.key} to={G.rails} ground="deep" kind="one" area={AREA}
        panes={[{ take: WEB.agentKeyList, region: R(100, 610, 370, 440), label: "Agent keys · MCP, read-only", accent: R(112, 864, 330, 46), accentAt: 12 }]} />

      <Split f={f} from={G.rails} to={G.mandate} ground="deep" kind="one" area={AREA}
        panes={[{ take: WEB.mandate, region: R(100, 250, 370, 420), label: "Agents · permissions and requests", redact: [REG.mandateKey] }]} />

      <Split f={f} from={G.mandate} to={G.review} ground="deep" kind="one" area={AREA}
        panes={[{ take: WEB.mandate, region: REG.mandateForm, label: "Mandate · a draft", accent: REG.mandateLimits, accentAt: 10, redact: [REG.mandateKey] }]} />

      <Split f={f} from={G.review} to={G.hero} ground="deep" kind="stack" area={AREA} gap={72} stagger={8}
        panes={[
          { take: WEB.agents, region: REG.agentsWaiting, label: "Requests wait for your review" },
          { take: WEB.agentsAudit, region: REG.agentsAudit, label: "Audit · every request and its outcome" },
        ]} />

      {f >= G.hero && <Triptych f={f} />}

      <ChapterTag text={TAG} ground="deep" t={f - G.charter} />
    </>
  );
};

/**
 * 2688–2880 · Hero 5. Three pieces, side by side, one per beat, each with
 * its word bound directly above its real control; then the signing line
 * under all three.
 */
const Triptych: React.FC<{ f: number }> = ({ f }) => {
  const parts: { take: Take; r: Region; word: string; note: string; redact?: Region[] }[] = [
    { take: WEB.mandate, r: R(108, 625, 352, 190), word: "Mandate", note: "What an agent may ask, and for how much", redact: [REG.mandateKey] },
    { take: WEB.fundLimits, r: R(100, 605, 370, 180), word: "Limit", note: "A fund halts at its drawdown" },
    { take: WEB.agents, r: REG.agentsWaiting, word: "Review", note: "Requests wait for you" },
  ];
  const s = 1.5;
  const gap = 56;
  const total = parts.reduce((a, p) => a + p.r.w * s, 0) + gap * 2;
  let x = (1920 - total) / 2;
  const top = 300;
  const boxes: Box[] = parts.map((p) => {
    const b = { x, y: top, w: p.r.w * s, h: p.r.h * s };
    x += p.r.w * s + gap;
    return b;
  });
  const sign = R(108, 945, 352, 75);
  const ss = 2.0;
  const signBox = { x: (1920 - sign.w * ss) / 2, y: 740, w: sign.w * ss, h: sign.h * ss };
  const signIn = f < G.sign ? 0 : prog(f, G.sign - 2, G.sign + 7, "land");
  return (
    <>
      <GroundFill ground="deep" />
      {parts.map((p, i) => {
        const at = G.heroBeats[i];
        if (f < at) return null;
        const t = prog(f, at - 2, at + 6, "land");
        const b = boxes[i];
        const cam = { x: p.r.x + p.r.w / 2, y: p.r.y + p.r.h / 2, s: s * mix(1, 1.012, prog(f, at, END, "lin")) };
        const local = { x: 0, y: 0, w: b.w, h: b.h };
        return (
          <div key={i} style={{ position: "absolute", left: b.x, top: b.y, width: b.w, height: b.h, opacity: t, transform: `translateY(${(1 - t) * 22}px) scale(${mix(0.97, 1, t)})` }}>
            <Shot source={p.take} cam={webCam(p.take, cam)} box={local} radius={14} border shadow={0.85}>
              {p.redact && <Redact cam={cam} box={local} regions={p.redact} />}
            </Shot>
            <div style={{ position: "absolute", left: 0, top: -112, fontFamily: F.display, fontWeight: 600, fontSize: 52, letterSpacing: "-0.02em", color: GROUND.deep.ink, opacity: t }}>{p.word}</div>
            <div style={{ position: "absolute", left: 2, top: -46, fontFamily: F.sans, fontWeight: 500, fontSize: 20, color: GROUND.deep.sub, opacity: t, whiteSpace: "nowrap" }}>{p.note}</div>
          </div>
        );
      })}
      {signIn > 0 && (
        <div style={{ position: "absolute", left: signBox.x, top: signBox.y, width: signBox.w, height: signBox.h, opacity: signIn, transform: `translateY(${(1 - signIn) * 18}px)` }}>
          <Shot source={WEB.mandate} cam={webCam(WEB.mandate, { x: sign.x + sign.w / 2, y: sign.y + sign.h / 2, s: ss })} box={{ x: 0, y: 0, w: signBox.w, h: signBox.h }} radius={12} border shadow={0.8}>
          </Shot>
          <PaneLabel text="Every swap and payment is signed in your own wallet" ground="deep" t={f - G.sign} x={2} y={-40} />
          <div style={{ position: "absolute", left: -20, top: 6, width: 5, height: 70 * prog(f, G.sign + 8, G.sign + 16, "land"), borderRadius: 3, background: C.lime }} />
        </div>
      )}
    </>
  );
};
