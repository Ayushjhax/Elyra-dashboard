import React from "react";
import { Sequence } from "remotion";
import cues from "../cues.json";
import { Mark, Shot, centre, type Region } from "../components/Shot";
import { Slate } from "../components/Slate";
import { clampCam, webCam } from "../lib/cam";
import { camAt, k, prog, type CamKey } from "../lib/motion";
import { WEB, WIDEN_GEO, type Take } from "../shots";
import { type Layout } from "../theme";

/* ---------------------------------------------------------------------------
   1200–1650 · The wider workspace, three composed shots.

   Portfolio, Scout and the Desk all open in the same column beside the chart,
   so the camera holds that column and the cuts change only what is in it:
   the column carries the eye from shot to shot. Each shot is labelled by the
   product itself: its column header is framed in.

   1200–1375  Portfolio: where the account is exposed ("See where you're exposed.")
   1375–1550  Scout · Smart money: the tracked cohort's signals, read live
   1550–1650  The Desk: the chair's memo on SOL
--------------------------------------------------------------------------- */

/* Each shot frames its column's own header (the product's label for it) down
   to the detail its mark lands on: `cy` is that span's centre (CSS px). */
type Part = { from: number; to: number; take: Take; video?: Take; detail: Region; label: string; cy: number };

export const Widen: React.FC<{ L: Layout; f: number }> = ({ L, f }) => {
  if (f < cues.portfolio || f >= 1650) return null;
  const wide = L.id === "wide";
  const full = { x: 0, y: 0, w: L.W, h: L.H };
  const G = WIDEN_GEO;
  const parts: Part[] = [
    { from: cues.portfolio, to: cues.scout, take: WEB.portfolio, detail: G.portfolioDetail, label: "Portfolio", cy: 440 },
    { from: cues.scout, to: cues.research, take: WEB.scout, video: WEB.scout1x, detail: G.scoutDetail, label: "Scout · Smart money", cy: 356 },
    { from: cues.research, to: 1650, take: WEB.desk, detail: G.deskDetail, label: "The Desk", cy: 530 },
  ];
  const part = parts.find((p) => f >= p.from && f < p.to)!;
  const col = centre(G.column);
  const d = centre(part.detail);
  // each shot: in on the column with the chart beside it, then down onto its header and detail
  const keys: CamKey[] = wide
    ? [k(part.from, col.x + 330, col.y + 40, 1.4), k(part.from + 26, d.x + 120, part.cy, 1.9, "land"), k(part.to, d.x + 110, part.cy + 6, 2.0, "lin")]
    : [k(part.from, col.x, col.y + 40, 2.1), k(part.from + 26, d.x, part.cy, 2.45, "land"), k(part.to, d.x, part.cy + 6, 2.55, "lin")];
  const cam = clampCam(camAt(keys, f), full);
  const accent = part.label === "Portfolio" ? cues.portfolioAccent : part.label === "The Desk" ? cues.researchAccent : cues.scoutAccent;

  return (
    <>
      {part.take.missing ? (
        <Slate box={full} note={part.take.note ?? ""} radius={0} />
      ) : part.video && !part.video.missing && f < part.from + 30 ? (
        <Sequence from={part.from} durationInFrames={30} layout="none">
          <Shot source={part.video} cam={webCam(part.video, cam)} box={full} startFrom={0} />
        </Sequence>
      ) : (
        <Shot source={part.take} cam={webCam(part.take, cam)} box={full}>
          <Mark cam={cam} box={full} region={part.detail} t={prog(f, accent, accent + 16, "land")} pad={8} />
        </Shot>
      )}
    </>
  );
};
