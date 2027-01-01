"use client";

import { useMemo } from "react";

import { ChangeValue } from "@/components/change-value";
import { ClubLineChart, type Hover } from "@/components/club-line-chart";
import type { RatingHistory } from "@/lib/api";
import { yAxis } from "@/lib/rating-chart";
import { AVERAGE_ELO, formatChange, formatRating, gameText, ranked, type RatingScale, slotName } from "@/lib/ratings";
import { team as clubFor } from "@/lib/teams";

/** Every club's rating through a season (ClubLineChart), around the average rule (0 pts / 1500 Elo). */
export function RatingsChart({ history, selected, colours, scale, hover, onHover, onToggle }: {
  history: RatingHistory;
  selected: string[];
  colours: Record<string, string>;
  scale: RatingScale;
  hover: Hover;
  onHover: (hover: Hover) => void;
  onToggle: (team: string) => void;
}) {
  const ppe = history.points_per_elo;
  const points = scale === "points" && ppe !== null;
  const series = useMemo(() => {
    const slotIndex = new Map(history.slots.map((s, i) => [s.key, i]));
    return history.teams.map((t) => ({
      team: t.team, points: t.points.map((p) => ({ slot: slotIndex.get(p.slot)!, value: p.rating })),
    }));
  }, [history]);
  const axis = useMemo(() => {
    const ratings = history.teams.flatMap((t) => t.points.map((p) => p.rating));
    const { min, max, ticks } = yAxis(Math.min(...ratings), Math.max(...ratings), scale, ppe);
    return { min, max, ticks: ticks.map((t) => ({ value: t.elo, label: t.label })) };
  }, [history, scale, ppe]);
  const order = ranked(history.teams);
  const describe = (name: string, elo: number) => `${clubFor(name).name} ${formatRating(elo, scale, ppe)}`;
  const label = `Ratings by round, ${history.season}. Highest: ${describe(order[0].team, order[0].rating)}. Lowest: ${describe(order.at(-1)!.team, order.at(-1)!.rating)}.`;

  const tooltip = (name: string, slot: number) => {
    const point = history.teams.find((t) => t.team === name)!.points.find((p) => p.slot === history.slots[slot].key)!;
    return (
      <>
        <p className="font-semibold">{clubFor(name).name}</p>
        <p className="text-muted">
          {slotName(point.slot)} ·{" "}
          <span className="cond marker-edge bg-marker px-1 text-base text-marker-ink">
            {formatRating(point.rating, scale, ppe)}
          </span>{" "}
          {point.game ? <ChangeValue text={formatChange(point.change, scale, ppe)} /> : null}
        </p>
        <p>{point.game ? gameText(point.game) : point.bye ? "Bye" : "Before its first game"}</p>
      </>
    );
  };

  return (
    <ClubLineChart label={label} slots={history.slots} series={series} axis={axis}
                   yTitle={points ? "Rating (points vs average)" : "Rating (Elo)"}
                   baseline={{ value: AVERAGE_ELO, left: points ? "0" : `${AVERAGE_ELO}`, right: "Avg" }}
                   selected={selected} colours={colours} hover={hover} onHover={onHover} onToggle={onToggle}
                   tooltip={tooltip} />
  );
}
