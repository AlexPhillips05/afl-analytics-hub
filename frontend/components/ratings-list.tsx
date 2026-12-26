"use client";

import { useState } from "react";

import { ChangeValue } from "@/components/change-value";
import { ClubSwatch } from "@/components/club-swatch";
import type { RatingTeam } from "@/lib/api";
import {
  formatChange, formatRating, nextSort, ranked, type RatingScale, recentChange, seasonChange, type Sort, sortClubs,
  type SortKey,
} from "@/lib/ratings";
import { team as clubFor } from "@/lib/teams";

const COLUMNS: { key: SortKey; label: string; width: string }[] = [
  { key: "rating", label: "Rating", width: "w-16" },
  { key: "last3", label: "Last 3", width: "w-14" },
  { key: "season", label: "Season", width: "w-16" },
];

/** A column heading that sorts the list: largest first, then smallest first on a second press. */
function SortHeading({ column, sort, onSort }: { column: (typeof COLUMNS)[number]; sort: Sort; onSort: () => void }) {
  const active = sort.key === column.key;
  const order = sort.dir === "desc" ? "largest first" : "smallest first";
  return (
    <button
      type="button"
      onClick={onSort}
      aria-label={`Sort by ${column.label.toLowerCase()}${active ? `, ${order}` : ""}`}
      className={`${column.width} flex cursor-pointer items-center justify-end gap-0.5 font-semibold uppercase transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${active ? "text-ink" : ""}`}
    >
      <span className="whitespace-nowrap">{column.label}</span>
      {active ? (
        <span aria-hidden="true" className="text-[0.625rem]">
          {sort.dir === "desc" ? "▼" : "▲"}
        </span>
      ) : null}
    </button>
  );
}

/** A change column's cell: the arrow green up or red down, the amount in ink. */
function Change({ label, text, width }: { label: string; text: string; width: string }) {
  return (
    <span className={`${width} text-right text-xs`}>
      <span className="sr-only">{label}: </span>
      <ChangeValue text={text} />
    </span>
  );
}

/**
 * Clubs by latest rating, re-sortable by any number column. Each row is a toggle that adds or removes the club's
 * line; a picked row shows its line colour at the end. Pointing at a row (or focusing it) lights up its line, and
 * pointing at a line shades its row. Rank is always the rating rank. Changes are over the club's
 * last three games and since the start of the season.
 */
export function RatingsList({ teams, selected, colours, scale, pointsPerElo, onToggle, hovered, onHover }: {
  teams: RatingTeam[];
  selected: string[];
  colours: Record<string, string>;
  scale: RatingScale;
  pointsPerElo: number | null;
  onToggle: (team: string) => void;
  hovered: string | null;              // the club being pointed at, here or on the chart: its row is shaded
  onHover: (team: string | null) => void;
}) {
  const [sort, setSort] = useState<Sort>({ key: "rating", dir: "desc" });
  const rank = new Map(ranked(teams).map((t, i) => [t.team, i + 1]));
  return (
    <div>
      <div className="flex gap-2 pb-2 pr-2 text-xs text-muted">
        <span aria-hidden="true" className="flex-1 pl-8 font-semibold tracking-wide uppercase">Club</span>
        {COLUMNS.map((column) => (
          <SortHeading key={column.key} column={column} sort={sort} onSort={() => setSort(nextSort(sort, column.key))} />
        ))}
        <span className="ml-2 w-1.5" />
      </div>
      <ol aria-label="Clubs by rating, tap to show on the chart" className="border-b">
        {sortClubs(teams, sort).map((t) => {
          const club = clubFor(t.team);
          const on = selected.includes(t.team);
          return (
            <li key={t.team} className="border-t">
              <button
                type="button"
                aria-pressed={on}
                data-club={t.team}
                data-hovered={hovered === t.team ? "true" : undefined}
                onClick={() => onToggle(t.team)}
                onPointerEnter={() => onHover(t.team)}
                onPointerLeave={() => onHover(null)}
                onFocus={() => onHover(t.team)}
                onBlur={() => onHover(null)}
                className="flex w-full cursor-pointer items-center gap-2 py-2 pr-2 text-left text-sm transition-colors duration-150 hover:bg-surface data-hovered:bg-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
              >
                <span className="cond w-6 text-right text-lg leading-none text-muted">{rank.get(t.team)}</span>
                <ClubSwatch club={club} compactOnPhone />
                <span className={`min-w-0 flex-1 truncate ${on ? "font-semibold" : ""}`}>
                  <span className="2xl:hidden">{club.short}</span>
                  <span className="hidden 2xl:inline">{club.name}</span>
                  <span className="sr-only 2xl:hidden"> ({club.name})</span>
                </span>
                <span className="cond w-16 text-right text-lg leading-none">
                  {rank.get(t.team) === 1 ? (
                    // The top-rated club's rating: the model's verdict, on fluoro (as the Brownlow leader's win chance).
                    <span data-top-rating="" className="marker-edge bg-marker px-1 text-marker-ink">
                      {formatRating(t.rating, scale, pointsPerElo)}
                    </span>
                  ) : (
                    formatRating(t.rating, scale, pointsPerElo)
                  )}
                </span>
                <Change label="Last 3 games" width="w-14" text={formatChange(recentChange(t), scale, pointsPerElo)} />
                <Change label="This season" width="w-16" text={formatChange(seasonChange(t), scale, pointsPerElo)} />
                <span
                  aria-hidden="true"
                  className="ml-2 h-6 w-1.5"
                  style={on ? { background: colours[t.team], boxShadow: "0 0 0 1px var(--field-edge)" } : undefined}
                />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
