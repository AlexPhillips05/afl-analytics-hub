import type { CSSProperties } from "react";

import type { BrownlowPlayer } from "@/lib/api";
import { rangeGeometry } from "@/lib/brownlow";

const one = (v: number) => v.toFixed(1);

/**
 * A player's projected total on the sheet's shared scale (0 to `max` votes): the 10-90% range as an outlined band,
 * the expected total as a fluoro block (the model's voice) and, once counted, the actual total as an ink tick.
 *
 * On arrival the bar draws out from zero: the band wipes in left to right while the fluoro block and then the tick
 * slide from 0 votes to their places (globals.css), delayed by `row` so the sheet's bars follow its diagonal. Each mark
 * sits in a full-width layer moved by translateX, so its percentage is of the bar's width and the slide is a transform.
 */
export function RangeBar({ player, max, row = 0 }: {
  player: Pick<BrownlowPlayer, "low" | "high" | "expected_total" | "actual_votes">;
  max: number;
  row?: number;
}) {
  const g = rangeGeometry(player, max);
  const label =
    `Expected ${one(player.expected_total)} votes, 10–90% outcome range ${player.low} to ${player.high}` +
    (player.actual_votes === null ? "" : `, actual ${player.actual_votes}`);
  const layer = "range-slide pointer-events-none absolute inset-0";
  return (
    <span role="img" aria-label={label} className="relative block h-5 w-20 shrink-0 sm:w-24"
          style={{ "--row": row } as CSSProperties}>
      <span className="absolute inset-x-0 top-[9px] h-0.5 bg-rule" />
      <span
        className="range-wipe absolute top-[5px] h-2.5 ring-[1.5px] ring-ink ring-inset"
        style={{ left: `${g.low}%`, width: `max(${g.high - g.low}%, 3px)` }}
      />
      <span data-mark="expected" className={layer} style={{ transform: `translateX(${g.expected}%)` }}>
        <span className="marker-edge absolute top-[3px] -left-[3px] h-3.5 w-1.5 bg-marker" />
      </span>
      {g.actual === null ? null : (
        <span data-mark="actual" className={layer} style={{ transform: `translateX(${g.actual}%)` }}>
          <span className="absolute top-0 -left-px h-5 w-0.5 bg-ink" />
        </span>
      )}
    </span>
  );
}
