import type { CSSProperties } from "react";

import type { FantasyPlayerRow } from "@/lib/api";
import { rangeGeometry, type Scale } from "@/lib/fantasy";

type RangeRow = Pick<FantasyPlayerRow, "season_avg_p10" | "season_avg_p90" | "expected_season_avg">;

/** "Season average 104.9, 10–90% range 87 to 123"; null when the player has no range. */
export function rangeText(row: RangeRow): string | null {
  const { season_avg_p10: low, season_avg_p90: high, expected_season_avg: avg } = row;
  if (low === null || high === null || avg === null) return null;
  return `Season average ${avg.toFixed(1)}, 10–90% outcome range ${Math.round(low)} to ${Math.round(high)}`;
}

/**
 * A player's projected season average on the board's shared scale: the 10–90% range as an outlined band and the
 * projection as a fluoro mark (the model's voice). Fills its cell's width, so every row shares one scale. Draws out
 * from the scale's start on arrival (the Brownlow range bar's wipe and slide, globals.css), delayed by `row`; the
 * board remounts on a sort or settings change, so the bars draw again. Nothing is drawn for a player with no range.
 */
export function FantasyRangeBar({ row, scale, index = 0 }: { row: RangeRow; scale: Scale; index?: number }) {
  const g = rangeGeometry(row, scale);
  const label = row.season_avg_p10 !== null && row.season_avg_p10 === row.season_avg_p90
    && row.expected_season_avg !== null ? `Season average ${row.expected_season_avg.toFixed(1)}` : rangeText(row);
  if (g === null || label === null) {
    return (
      <span className="text-sm text-muted">
        <span aria-hidden="true">—</span>
        <span className="sr-only">No range</span>
      </span>
    );
  }
  // Rows far down the board start with the first screenful rather than queueing behind it.
  // 750ms rather than the Brownlow bar's 520ms: these bars are wider, so the same time would read as faster.
  const style = { "--row": Math.min(index, 24), "--range-ms": "750ms" } as CSSProperties;
  return (
    <span role="img" aria-label={label} title={label} className="relative block h-5 w-full" style={style}>
      <span className="absolute inset-x-0 top-[9px] h-0.5 bg-rule" />
      {/* A range running below the scale is clipped there, its left end left open. A finished season has no range
          (its 10th and 90th percentiles are the actual average): the mark alone. */}
      {row.season_avg_p10 === row.season_avg_p90 ? null : (
        <span
          data-open-low={g.openLow ? "" : undefined}
          className={`range-wipe absolute top-[5px] h-2.5 border-[1.5px] border-ink ${g.openLow ? "border-l-0" : ""}`}
          style={{ left: `${g.low}%`, width: `max(${g.high - g.low}%, 3px)` }}
        />
      )}
      <span data-mark="expected" className="range-slide pointer-events-none absolute inset-0"
            style={{ transform: `translateX(${g.expected}%)` }}>
        <span className="marker-edge absolute top-[3px] -left-[3px] h-3.5 w-1.5 bg-marker" />
      </span>
    </span>
  );
}
