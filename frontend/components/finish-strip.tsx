import type { CSSProperties } from "react";

import { chance, finishSummary, ordinal } from "@/lib/ladder";

const CELL = 7; // px per place
const GAP = 1; // px between places
const FINALS_GAP = 6; // extra px before the first place outside the finals
const MIN_FILL = 2; // px: any non-zero share shows at least this tall, so every visible fill carries its edge

/** The strip's width for `places` places, so a header can label its ends ("1st" ... "18th"). */
export function finishStripWidth(places: number): number {
  return places * CELL + (places - 1) * GAP + FINALS_GAP;
}

/**
 * Where a club might finish: one cell per place, filled fluoro (the model's voice) to that place's share, scaled to
 * the club's most likely place so the shape reads at a glance. A gap marks the finals line. The fills grow up on
 * arrival, staggered by `row` (the club's ladder row) and place, one bar-in step (18ms) each, the same sweep as the
 * record's round strip. Every fill takes the light-mode hairline ink edge
 * (marker-edge-bar; none in dark mode); a non-zero share is at least MIN_FILL tall so a sliver isn't a bare line.
 */
export function FinishStrip({ positions, finalsSpots, row = 0 }: {
  positions: number[];
  finalsSpots: number;
  row?: number;
}) {
  const peak = Math.max(...positions, 0.0001);
  return (
    <div role="img" aria-label={finishSummary(positions)} className="flex h-6 items-end gap-px">
      {positions.map((share, i) => (
        <span
          key={i}
          title={`${ordinal(i + 1)}: ${chance(share)}`}
          className={`flex h-full w-[7px] flex-col justify-end bg-rule ${i === finalsSpots ? "ml-1.5" : ""}`}
        >
          <span
            className="bar-in marker-edge-bar block bg-marker"
            style={{
              height: share > 0 ? `max(${MIN_FILL}px, ${(share / peak) * 100}%)` : 0,
              "--i": row + i,
            } as CSSProperties}
          />
        </span>
      ))}
    </div>
  );
}
