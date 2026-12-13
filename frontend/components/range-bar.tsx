import type { BrownlowPlayer } from "@/lib/api";
import { rangeGeometry } from "@/lib/brownlow";

const one = (v: number) => v.toFixed(1);

/**
 * A player's projected total on the sheet's shared scale (0 to `max` votes): the 10-90% range as an outlined band,
 * the expected total as a fluoro block (the model's voice) and, once counted, the actual total as an ink tick.
 */
export function RangeBar({ player, max }: {
  player: Pick<BrownlowPlayer, "low" | "high" | "expected_total" | "actual_votes">;
  max: number;
}) {
  const g = rangeGeometry(player, max);
  const label =
    `Expected ${one(player.expected_total)} votes, 10–90% range ${player.low} to ${player.high}` +
    (player.actual_votes === null ? "" : `, actual ${player.actual_votes}`);
  return (
    <span role="img" aria-label={label} className="relative block h-5 w-20 shrink-0 sm:w-24">
      <span className="absolute inset-x-0 top-[9px] h-0.5 bg-rule" />
      <span
        className="absolute top-[5px] h-2.5 ring-[1.5px] ring-ink ring-inset"
        style={{ left: `${g.low}%`, width: `max(${g.high - g.low}%, 3px)` }}
      />
      <span
        className="marker-edge absolute top-[3px] h-3.5 w-1.5 bg-marker"
        style={{ left: `calc(${g.expected}% - 3px)` }}
      />
      {g.actual === null ? null : (
        <span className="absolute top-0 h-5 w-0.5 bg-ink" style={{ left: `calc(${g.actual}% - 1px)` }} />
      )}
    </span>
  );
}
