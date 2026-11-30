import React from "react";
import { Img, staticFile } from "remotion";
import cues from "../cues.json";
import { Backdrop } from "../components/Backdrop";
import { Device, type DeviceT } from "../components/Device";
import { PhoneScreen } from "../components/PhoneScreen";
import { mix, prog } from "../lib/motion";
import { PHONE } from "../shots";
import { C, F, type Layout } from "../theme";

/* ---------------------------------------------------------------------------
   3000–3300 · The end card, held for the full five seconds.

   On the biggest downbeat (3000) everything arrives together: the emblem
   (mobile/assets/images/elyra-emblem.png), the wordmark, the line, the real
   handset screen and a small getelyra.xyz.

   card = "live"        "Live on Solana dApp Store" and the official badge,
                        mobile/assets/dapp.png (696 × 273) at a uniform scale,
                        no filter, tint, crop or effect. Only once the public
                        listing is confirmed.
   card = "prerelease"  "Coming to Solana Mobile". The badge reads "Get it on
                        Solana dApp Store", so it is left out until it is true.
--------------------------------------------------------------------------- */

export type Card = "live" | "prerelease";
const BADGE_W = 696;
const BADGE_H = 273;

export const End: React.FC<{ L: Layout; f: number; card: Card }> = ({ L, f, card }) => {
  const E = cues.endCard;
  if (f < E) return null;
  const wide = L.id === "wide";
  const a = prog(f, E, E + 9, "out"); // arrives on the downbeat, settles in 9 frames
  const settle = mix(1.035, 1, prog(f, E, E + 26, "land"));
  const drift = prog(f, E, 3300, "lin");
  const live = card === "live";

  const device: DeviceT = wide
    ? { x: 960, y: 548, s: 0.33 * settle, ry: mix(-8, -5, drift), rx: 2.5 }
    : { x: 540, y: 772, s: 0.3 * settle, ry: mix(-6, -3.5, drift), rx: 2 };

  const line = live ? ["Live on", "Solana", "dApp Store"] : ["Coming to", "Solana", "Mobile"];
  const lineStyle: React.CSSProperties = {
    fontFamily: F.display,
    fontWeight: 600,
    letterSpacing: "-0.02em",
    lineHeight: 1.0,
    color: C.ivory,
  };
  const brand = (emblem: number, word: number) => (
    <div style={{ display: "flex", alignItems: "center", gap: emblem * 0.22 }}>
      <Img src={staticFile("brand/elyra-emblem.png")} style={{ width: emblem, height: emblem }} />
      <div style={{ fontFamily: F.serif, fontSize: word, color: C.ivory, lineHeight: 1, letterSpacing: "-0.01em" }}>Elyra</div>
    </div>
  );

  return (
    <>
      <Backdrop W={L.W} H={L.H} glowX={device.x} glowY={device.y} glow={a} />
      <div style={{ position: "absolute", inset: 0, opacity: a }}>
        <Device t={device} status="asset" time="12:41" shadow={1}>
          <PhoneScreen take={PHONE.sol} at={E} startFrom={3 * 60} />
        </Device>
      </div>
      {wide ? (
        <>
          <div style={{ position: "absolute", left: 104, top: 548 - 180, opacity: a, transform: `scale(${settle})`, transformOrigin: "0 50%" }}>
            {line.map((w) => (
              <div key={w} style={{ ...lineStyle, fontSize: 118 }}>
                {w}
              </div>
            ))}
          </div>
          <div style={{ position: "absolute", left: 1270, top: live ? 548 - 236 : 548 - 110, width: BADGE_W * 0.8, opacity: a, transform: `scale(${settle})`, transformOrigin: "0 50%" }}>
            {brand(96, 78)}
            {live && <Img src={staticFile("brand/dapp.png")} style={{ marginTop: 40, width: BADGE_W * 0.8, height: BADGE_H * 0.8, display: "block" }} />}
            <div style={{ marginTop: 34, fontFamily: F.sans, fontWeight: 500, fontSize: 30, color: C.stone, letterSpacing: "0.01em" }}>getelyra.xyz</div>
          </div>
        </>
      ) : (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: 176, display: "flex", justifyContent: "center", opacity: a }}>{brand(96, 80)}</div>
          <div style={{ position: "absolute", left: 0, right: 0, top: live ? 1226 : 1262, textAlign: "center", opacity: a, transform: `scale(${settle})` }}>
            <div style={{ ...lineStyle, fontSize: 88 }}>{live ? "Live on" : "Coming to"}</div>
            <div style={{ ...lineStyle, fontSize: 88 }}>{live ? "Solana dApp Store" : "Solana Mobile"}</div>
          </div>
          {live && (
            <div style={{ position: "absolute", left: (L.W - BADGE_W * 0.66) / 2, top: 1436, opacity: a }}>
              <Img src={staticFile("brand/dapp.png")} style={{ width: BADGE_W * 0.66, height: BADGE_H * 0.66, display: "block" }} />
            </div>
          )}
          <div style={{ position: "absolute", left: 0, right: 0, top: live ? 1650 : 1478 + 40, textAlign: "center", fontFamily: F.sans, fontWeight: 500, fontSize: 30, color: C.stone, opacity: a }}>getelyra.xyz</div>
        </>
      )}
    </>
  );
};
