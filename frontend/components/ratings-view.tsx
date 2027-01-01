"use client";

import { type ReactNode, useMemo, useState } from "react";

import type { Hover } from "@/components/club-line-chart";
import { RatingsChart } from "@/components/ratings-chart";
import { RatingsList } from "@/components/ratings-list";
import { ScaleSwitch, useRatingScale } from "@/components/scale-switch";
import type { RatingHistory } from "@/lib/api";
import { defaultSelection, lineColours } from "@/lib/ratings";

/**
 * The Ratings page body: a top row (the page's intro, then Clubs: Show all / Clear all, Points | Elo, and the season
 * select), then the chart beside the ranked list (below it on phones). Every club starts picked; key by season to
 * reset. Lines wear club primaries only (no clash colours).
 */
export function RatingsView({ history, intro, seasonSelect }: {
  history: RatingHistory;
  intro?: ReactNode;
  seasonSelect?: ReactNode;
}) {
  const scale = useRatingScale(history.points_per_elo !== null);
  const [selected, setSelected] = useState(() => defaultSelection(history.teams));
  const [hover, setHover] = useState<Hover>(null);
  const allShown = selected.length === history.teams.length;
  const colours = useMemo(() => lineColours(selected), [selected]);
  const toggle = (name: string) =>
    setSelected((current) => (current.includes(name) ? current.filter((n) => n !== name) : [...current, name]));
  const toggleAll = () => setSelected(allShown ? [] : history.teams.map((t) => t.team));

  return (
    <>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        {intro}
        <div className="flex flex-col gap-1 text-xs font-semibold text-muted">
          <span aria-hidden="true">Clubs</span>
          <button
            type="button"
            onClick={toggleAll}
            className="h-10 cursor-pointer border-[1.5px] border-rule-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-ground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {allShown ? "Clear all" : "Show all"}
          </button>
        </div>
        <ScaleSwitch pointsAvailable={history.points_per_elo !== null} />
        {seasonSelect}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,1.8fr)_minmax(26rem,1fr)] xl:items-start">
        <div className="xl:sticky xl:top-6">
          {history.slots.length < 2 ? (
            <div className="border-t-[3px] border-rule-strong pt-4">
              <h2 className="cond text-2xl leading-tight">No games yet</h2>
              <p className="mt-2 max-w-[48ch] text-sm leading-6 text-muted">
                The chart starts once Round 1 is played: each club&apos;s line begins at the rating it carried over
                from last season, listed here, then moves after every game.
              </p>
            </div>
          ) : (
            <RatingsChart history={history} selected={selected} colours={colours} scale={scale} hover={hover}
                          onHover={setHover} onToggle={toggle} />
          )}
        </div>
        <RatingsList teams={history.teams} selected={selected} colours={colours} scale={scale}
                     pointsPerElo={history.points_per_elo} onToggle={toggle} hovered={hover?.team ?? null}
                     onHover={(team) => setHover(team === null ? null : { team, slot: null })} />
      </div>
    </>
  );
}
