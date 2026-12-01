import React from "react";
import { Img, OffthreadVideo, Sequence, staticFile } from "remotion";
import cues from "../cues.json";
import { Accent, ChapterTag, GroundFill, PaneLabel } from "../components/Layout";
import { Device, type DeviceT } from "../components/Device";
import type { Region } from "../components/Shot";
import { mix, prog } from "../lib/motion";
import { PHONE, R, type Take } from "../shots";

/* ---------------------------------------------------------------------------
   3360–4032 · The native app on a Solana Seeker (forest ground).

     3360  the panel's edge becomes the handset's side rail, and it turns to
           face the camera at full height: Markets, live
     3456  Markets: the SOL chart with prior-day pivots
     3552  Ask Elyra: a brief and its sources
     3648  Portfolio: risk and DeFi
     3696  Research: an earnings report
     3744  wallet review: Ask, review, sign; nothing is sent until you sign
     3768  a price alert at the pivot
     3816  the inbox
     3840  the Solana dApp Store listing, "Elyra: Crypto Companion", Open

   From 3456 the handset sits left at full height and the same screen is
   cropped beside it at a readable size, top and bottom aligned with the
   handset's body. Every screen is the Seeker's own capture; the handset's
   body is drawn (no physical pickup or macro was filmed).
--------------------------------------------------------------------------- */

const M = cues.mobile;
const END = cues.close;
const TAG = "Native on Solana Seeker";

type Beat = {
  at: number;
  to: number;
  take: Take;
  /** source seconds at `at`, and the rate (video takes) */
  from?: number;
  rate?: number;
  /** the crop beside the handset (app-area px, 1200 × 2520) */
  crop: Region;
  label: string;
  accent?: Region;
};

const BEATS: Beat[] = [
  { at: M.chart, to: M.ask, take: PHONE.sol, from: 3, crop: R(0, 430, 1200, 1300), label: "Markets · prior-day pivots" },
  { at: M.ask, to: M.account, take: PHONE.askPass, from: 3.2, rate: 1.2, crop: R(0, 700, 1200, 1300), label: "Ask Elyra · with its sources" },
  { at: M.account, to: M.research, take: PHONE.portfolio, crop: R(0, 1160, 1200, 1300), label: "Portfolio · risk and DeFi" },
  { at: M.research, to: M.wallet, take: PHONE.report, crop: R(0, 600, 1200, 1300), label: "Research · an earnings report" },
  { at: M.wallet, to: M.alert, take: PHONE.actions, crop: R(0, 1100, 1200, 1300), label: "Wallet review · nothing is sent until you sign" },
  { at: M.alert, to: M.inbox, take: PHONE.alert, from: 8.6, crop: R(0, 1060, 1200, 1300), label: "Price alert" },
  { at: M.inbox, to: M.store, take: PHONE.inbox, crop: R(0, 150, 1200, 1300), label: "Inbox" },
  { at: M.store, to: END, take: PHONE.store1x, from: 0.2, crop: R(0, 220, 1200, 1300), label: "Solana dApp Store · listed", accent: R(912, 600, 240, 110) },
];

/** One screen of the app area: a still or a video playing from `from` seconds at `at`. */
const Screen: React.FC<{ beat: Beat; until: number }> = ({ beat, until }) =>
  beat.take.video ? (
    <Sequence from={beat.at} durationInFrames={Math.max(1, until - beat.at)} layout="none">
      <OffthreadVideo src={staticFile(beat.take.src)} startFrom={Math.round((beat.from ?? 0) * 60)} playbackRate={beat.rate ?? 1} muted style={{ position: "absolute", left: 0, top: 0, width: 1200, height: 2520 }} />
    </Sequence>
  ) : (
    <Img src={staticFile(beat.take.src)} style={{ position: "absolute", left: 0, top: 0, width: 1200, height: 2520 }} />
  );

export const Mobile: React.FC<{ f: number }> = ({ f }) => {
  if (f < M.reveal || f >= END) return null;
  const S = 0.33; // body 904 px tall: the handset fills most of the frame's height
  // 3360: the side rail where the panel's edge was, then the turn to face
  const turn = prog(f, M.reveal, M.reveal + 30, "land");
  const slide = prog(f, M.chart - 6, M.chart + 12, "land");
  const t: DeviceT = {
    x: mix(960, 480, slide),
    y: 540,
    s: S * mix(1, 1.012, prog(f, M.reveal + 20, M.chart, "lin")) * mix(1.012, 1, slide),
    ry: mix(88, -7, turn) * (1 - slide) + mix(-7, -4, prog(f, M.chart, END, "lin")) * slide,
    rx: mix(0, 1.5, turn),
  };
  const beat = BEATS.find((b) => f >= b.at && f < b.to);
  const screenBeat: Beat = beat ?? { at: M.reveal, to: M.chart, take: PHONE.markets, from: 0, crop: R(0, 0, 1200, 1300), label: "" };
  return (
    <>
      <GroundFill ground="forest" />
      <Device t={t} status="asset" time="12:41" shadow={0.9 * prog(f, M.reveal + 16, M.reveal + 30, "out")}>
        <Screen key={screenBeat.at} beat={screenBeat} until={screenBeat.to} />
      </Device>
      {beat && <Crop f={f} beat={beat} />}
      <ChapterTag text={TAG} ground="forest" t={f - M.reveal} y={34} />
    </>
  );
};

/** The screen beside the handset, cropped to read: top and bottom on the body's. */
const Crop: React.FC<{ f: number; beat: Beat }> = ({ f, beat }) => {
  const top = 88, h = 904; // the handset body's top and height
  const s = h / beat.crop.h;
  const w = beat.crop.w * s;
  const left = 800;
  const t = f - beat.at;
  const a = beat.at === M.chart ? prog(t, 4, 14, "land") : 1;
  const push = mix(1, 1.025, prog(f, beat.at, beat.to, "lin"));
  return (
    <div style={{ position: "absolute", left, top, width: w, height: h, opacity: a, transform: `translateX(${(1 - a) * 40}px)` }}>
      <div style={{ position: "absolute", inset: 0, borderRadius: 18, overflow: "hidden", boxShadow: "0 24px 60px rgba(21,23,15,0.28), 0 4px 14px rgba(21,23,15,0.18)" }}>
        <div style={{ position: "absolute", left: (w - 1200 * s * push) / 2, top: -beat.crop.y * s * push - (h * (push - 1)) / 2, width: 1200, height: 2520, transform: `scale(${s * push})`, transformOrigin: "0 0" }}>
          <Screen beat={beat} until={beat.to} />
        </div>
        {beat.accent && (
          <Accent
            cam={{ x: 600, y: beat.crop.y + beat.crop.h / 2, s: s * push }}
            box={{ w, h }}
            region={beat.accent}
            t={prog(f, beat.at + 30, beat.at + 40, "land")}
            pad={8}
          />
        )}
      </div>
      <PaneLabel text={beat.label} ground="forest" t={t} x={2} y={-36} size={20} />
    </div>
  );
};
