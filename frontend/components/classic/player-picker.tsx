"use client";

import { useEffect, useId, useRef, useState } from "react";

import { PANEL_BUTTON } from "@/components/classic/buttons";
import { ClubChip } from "@/components/club-swatch";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { SearchIcon } from "@/components/icons";
import type { ClassicSquadPlayer } from "@/lib/api";
import { money } from "@/lib/classic";
import type { SquadState } from "@/lib/classic-squad/state";
import { matchesSearch, SEARCH_MAX } from "@/lib/fantasy";
import { team } from "@/lib/teams";

/** Players drawn at first; "Show more" adds as many again. */
const PAGE = 40;

/** With the visitor's own averages, the highest first. */
export const byAverage = (players: ClassicSquadPlayer[], edits: SquadState["edits"]): ClassicSquadPlayer[] =>
  players.map((p) => ({ ...p, avg: edits[p.player_id]?.average ?? p.avg }))
    .sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1) || a.name.localeCompare(b.name));

/** A searchable list of players to choose one from. Choosing one clears the search, which he was found by. */
export function PlayerPicker({ players, verb, focus = null, height, nobody, onPick }: {
  players: ClassicSquadPlayer[];
  /** What choosing one does, for his button's name: "Add". */
  verb: string;
  /** Move to the search box when this changes; null never does. */
  focus?: string | null;
  /** The list's height where it scrolls by itself. */
  height: string;
  /** What to say when nobody is listed. */
  nobody: (search: string) => string;
  onPick: (p: ClassicSquadPlayer) => void;
}) {
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const input = useRef<HTMLInputElement>(null);
  const searchId = useId();
  useEffect(() => { if (focus !== null) input.current?.focus({ preventScroll: true }); }, [focus]);
  const found = players.filter((p) => matchesSearch(p.name, text));
  return (
    <>
      <div className="relative mt-2.5">
        <label htmlFor={searchId} className="sr-only">Search players</label>
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted" />
        <input
          ref={input} id={searchId} type="search" value={text} maxLength={SEARCH_MAX} autoComplete="off"
          spellCheck={false} placeholder="Name"
          onChange={(e) => { setText(e.target.value); setLimit(PAGE); }}
          onKeyDown={(e) => { if (e.key === "Escape" && text) { e.preventDefault(); setText(""); } }}
          className="h-10 w-full border-[1.5px] border-rule-strong bg-surface pr-3 pl-8 text-sm font-semibold text-ink
            transition-colors duration-150 placeholder:font-normal placeholder:text-muted hover:bg-ground
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus
            pointer-coarse:text-base"
        />
      </div>
      {/* Where it scrolls by itself it runs to the panel's edge, so that is what cuts a row. */}
      <div className={`mt-2 xl:-mb-3 xl:pb-3 ${height}`}>
        {found.length === 0 ? <p className="py-3 text-sm text-muted">{nobody(text.trim())}</p> : (
          <ul>
            {found.slice(0, limit).map((p) => (
              <li key={p.player_id} className="border-t border-rule">
                <button
                  type="button"
                  aria-label={`${verb} ${p.name}, ${team(p.team).name}, ${money(p.price)}, ${
                    p.avg === null ? "no projected average" : `projected average ${p.avg.toFixed(1)}`}`}
                  onClick={() => { setText(""); onPick(p); }}
                  className="flex min-h-12 w-full items-center gap-2 py-1 text-left text-sm transition-colors
                    duration-150 hover:bg-ground focus-visible:outline-2 focus-visible:-outline-offset-2
                    focus-visible:outline-focus"
                >
                  <ClubChip club={team(p.team)} />
                  <span className="min-w-0 grow">
                    <b className="block leading-[18px] font-semibold">{p.name}</b>
                    <span className="mt-0.5 flex"><FantasyPositionTags positions={p.positions} /></span>
                  </span>
                  <span className="shrink-0 text-right leading-[18px]">
                    <span className="block font-semibold">{p.avg === null ? "–" : p.avg.toFixed(1)}</span>
                    <span className="mt-0.5 block text-[13px] text-muted">{money(p.price)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {found.length > limit ? (
          <button type="button" onClick={() => setLimit(limit + PAGE)} className={`${PANEL_BUTTON} mt-2 w-full`}>
            Show {Math.min(PAGE, found.length - limit)} more of {found.length}
          </button>
        ) : null}
      </div>
    </>
  );
}
