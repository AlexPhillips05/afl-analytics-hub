"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { ChevronIcon, CrossIcon, SearchIcon } from "@/components/icons";
import { Select } from "@/components/round-picker";
import type { FantasySeason } from "@/lib/api";
import {
  FANTASY_LIMITS, POSITIONS, SEARCH_MAX, fantasyExportHref, fantasyHref, roundLabel, type FantasyParams, type FantasySort,
  type VorpBasis,
} from "@/lib/fantasy";

const SORT_LABELS: Record<FantasySort, string> = {
  avg: "Season average", total: "Total", vorp: "VORP", games: "Games", next: "Next game",
};

function steps(name: keyof typeof FANTASY_LIMITS): number[] {
  const { min, max, step } = FANTASY_LIMITS[name];
  return Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
}

function useNavigate(params: FantasyParams) {
  const router = useRouter();
  return (overrides: Partial<FantasyParams>) => router.push(fantasyHref(params, overrides), { scroll: false });
}

/** Season and the round the projection was made after, as native selects beside the title. */
export function FantasyPeriod({ params, seasons, season, round }: {
  params: FantasyParams; seasons: FantasySeason[]; season: number; round: number;
}) {
  const go = useNavigate(params);
  // Earliest first (Pre-season, Opening Round, Round 1, ...); the page still opens on the latest.
  const rounds = [...(seasons.find((s) => s.season === season)?.rounds ?? [round])].sort((a, b) => a - b);
  return (
    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-end sm:gap-4">
      <div className="w-full sm:w-[11.5rem]">
        <Select label="Season" value={season}
                onChange={(v) => go({ season: Number(v), round: undefined, player: undefined })}>
          {seasons.map((s) => (
            <option key={s.season} value={s.season}>
              {s.source === "backtest" ? `${s.season} (backtest)` : s.season}
            </option>
          ))}
        </Select>
      </div>
      <div className="w-full sm:w-[11rem]">
        <Select label="After round" value={round}
                onChange={(v) => go({ season, round: Number(v), player: undefined })}>
          {rounds.map((r) => (
            <option key={r} value={r}>{roundLabel(r)}</option>
          ))}
        </Select>
      </div>
    </div>
  );
}

/** This round view: season and the game round (the rounds with fixtures, by name), as native selects. */
export function FantasyRoundPeriod({ params, seasons, season, game, rounds }: {
  params: FantasyParams; seasons: FantasySeason[]; season: number; game: number;
  rounds: { round_number: number; round_name: string }[];
}) {
  const go = useNavigate(params);
  return (
    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-end sm:gap-4">
      <div className="w-full sm:w-[11.5rem]">
        <Select label="Season" value={season}
                onChange={(v) => go({ season: Number(v), round: undefined, game: undefined, player: undefined })}>
          {seasons.map((s) => (
            <option key={s.season} value={s.season}>
              {s.source === "backtest" ? `${s.season} (backtest)` : s.season}
            </option>
          ))}
        </Select>
      </div>
      <div className="w-full sm:w-[15rem]">
        <Select label="Round" value={game} onChange={(v) => go({ game: Number(v), player: undefined })}>
          {[...rounds].sort((a, b) => a.round_number - b.round_number).map((r) => (
            <option key={r.round_number} value={r.round_number}>{r.round_name}</option>
          ))}
        </Select>
      </div>
    </div>
  );
}

const segment =
  "-ml-[1.5px] flex h-10 items-center border-[1.5px] border-rule-strong px-3 text-sm font-semibold first:ml-0 " +
  "transition-colors duration-150 focus-visible:relative focus-visible:z-[1]";
const segmentState = (on: boolean) => (on ? "bg-ink text-ground" : "bg-surface text-ink hover:bg-ground");

/**
 * The board's controls: the view switch and position filter (links), the sort and the draft league's settings
 * (native selects). Every choice lives in the URL. Below lg the league settings fold into a disclosure.
 */
export function FantasySettings({ params }: { params: FantasyParams }) {
  const go = useNavigate(params);
  const [open, setOpen] = useState(false);
  const panel = useId();
  const { leagueSize, def, mid, ruc, fwd, flex, bench } = params;
  const league = `${leagueSize} teams, ${def}-${mid}-${ruc}-${fwd}${flex > 0 ? ` +${flex} FLEX` : ""}, INT ${bench}`
    + (params.basis === "game" ? ", VORP per game played" : "");
  // Draft mode sorts only by avg, total or vorp: any other sort shows as vorp (what the board uses).
  const draftSorts: FantasySort[] = ["avg", "total", "vorp"];
  const sortOptions = params.draft ? draftSorts : (Object.keys(SORT_LABELS) as FantasySort[]);
  const effectiveSort: FantasySort = params.draft && !draftSorts.includes(params.sort) ? "vorp" : params.sort;

  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-y border-rule py-2.5 sm:gap-x-6">
      <nav aria-label="Fantasy views" className="flex">
        {(["rankings", "round"] as const).map((view) => (
          <Link key={view} href={fantasyHref(params, { view, player: undefined, q: undefined })} scroll={false}
                aria-current={params.view === view ? "true" : undefined}
                className={`${segment} ${segmentState(params.view === view)}`}>
            {view === "rankings" ? "Season" : "This round"}
          </Link>
        ))}
      </nav>
      {params.view === "round" ? (
        <>
          <div role="group" aria-labelledby={`${panel}-layout`} className="flex flex-col gap-1">
            <span id={`${panel}-layout`} className="text-xs font-semibold text-muted">Show</span>
            <div className="flex">
              {(["players", "games"] as const).map((layout) => (
                <Link key={layout} href={fantasyHref(params, { layout, player: undefined })} scroll={false}
                      aria-current={params.layout === layout ? "true" : undefined}
                      className={`${segment} ${segmentState(params.layout === layout)}`}>
                  {layout === "players" ? "Players" : "By game"}
                </Link>
              ))}
            </div>
          </div>
          {params.layout === "players" ? (
            <>
          <div role="group" aria-labelledby={`${panel}-position`} className="flex flex-col gap-1">
            <span id={`${panel}-position`} className="text-xs font-semibold text-muted">Position</span>
            <div className="flex">
              {POSITIONS.map((position) => (
                <Link key={position}
                      href={fantasyHref(params, { position, all: false, player: undefined })}
                      scroll={false}
                      aria-current={params.position === position ? "true" : undefined}
                      className={`${segment} min-w-11 justify-center ${segmentState(params.position === position)}`}>
                  {position === "ALL" ? "All" : position}
                </Link>
              ))}
            </div>
          </div>
              <PlayerSearch params={params} />
            </>
          ) : null}
        </>
      ) : null}
      {params.view === "rankings" ? (
        <>
          <Link href={fantasyHref(params, {
                  draft: !params.draft, all: false, player: undefined,
                  sort: params.draft ? params.sort : "vorp",
                })}
                scroll={false}
                aria-current={params.draft ? "true" : undefined}
                className={`${segment} ${segmentState(params.draft)}`}>
            Draft mode
          </Link>
          <div role="group" aria-labelledby={`${panel}-position`} className="flex flex-col gap-1">
            <span id={`${panel}-position`} className="text-xs font-semibold text-muted">Position</span>
            <div className="flex">
              {POSITIONS.map((position) => (
                <Link key={position}
                      href={fantasyHref(params, { position, all: false, player: undefined })}
                      scroll={false}
                      aria-current={params.position === position ? "true" : undefined}
                      className={`${segment} min-w-11 justify-center ${segmentState(params.position === position)}`}>
                  {position === "ALL" ? "All" : position}
                </Link>
              ))}
            </div>
          </div>
          <div className="w-[10.5rem]">
            <Select label="Sort" value={effectiveSort}
                    onChange={(v) => go({ sort: v as FantasySort })}>
              {sortOptions.map((s) => (
                <option key={s} value={s}>{SORT_LABELS[s]}</option>
              ))}
            </Select>
          </div>
          <PlayerSearch params={params} />
          {params.draft ? null : (
            <a href={fantasyExportHref(params)} download
               className="flex h-10 items-center text-sm font-semibold text-muted underline transition-colors duration-150
                 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              Export CSV
            </a>
          )}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panel}
            onClick={() => setOpen((o) => !o)}
            className={`flex h-10 items-center gap-2 text-sm font-semibold transition-colors duration-150 lg:hidden ${
              open ? "text-ink" : "text-muted hover:text-ink"
            }`}
          >
            League settings
            <span className="hidden font-normal text-muted sm:inline">{league}</span>
            <ChevronIcon className={`size-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
          </button>
          <div
            id={panel}
            role="group"
            aria-label="League settings"
            className={`${open ? "grid" : "hidden"} w-full grid-cols-4 gap-2 sm:grid-cols-9 lg:ml-auto lg:flex
              lg:w-auto lg:gap-3`}
          >
            <LeagueSelect label="Teams" value={params.leagueSize} options={steps("leagueSize")}
                          wide onChange={(v) => go({ leagueSize: v })} />
            <LeagueSelect label="DEF" value={params.def} options={steps("def")} onChange={(v) => go({ def: v })} />
            <LeagueSelect label="MID" value={params.mid} options={steps("mid")} onChange={(v) => go({ mid: v })} />
            <LeagueSelect label="RUC" value={params.ruc} options={steps("ruc")} onChange={(v) => go({ ruc: v })} />
            <LeagueSelect label="FWD" value={params.fwd} options={steps("fwd")} onChange={(v) => go({ fwd: v })} />
            <LeagueSelect label="FLEX" value={params.flex} options={steps("flex")} onChange={(v) => go({ flex: v })} />
            <LeagueSelect label="INT" value={params.bench} options={steps("bench")}
                          onChange={(v) => go({ bench: v })} />
            {/* VORP per remaining round counts the games a player will miss; per game played assumes your INT covers them. */}
            <div className="col-span-4 sm:col-span-2 lg:w-[7.5rem]">
              <Select label="VORP basis" value={params.basis} onChange={(v) => go({ basis: v as VorpBasis })}>
                <option value="round">Per round</option>
                <option value="game">Per game played</option>
              </Select>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** How long typing pauses before the search updates the board. */
const SEARCH_DELAY_MS = 250;

/**
 * Rankings search: as you type, the board narrows to players whose name contains every word (case and accents
 * ignored), each at his overall rank. Lives in the URL (`q`), updated in place (no history entry per keystroke).
 */
function PlayerSearch({ params }: { params: FantasyParams }) {
  const router = useRouter();
  const [text, setText] = useState(params.q ?? "");
  // The last search this box sent, and the URL's search as last seen: a URL change the box didn't send (Clear search,
  // Back) resets the text; its own don't, so a keystroke made while the URL catches up is kept.
  const [sent, setSent] = useState(params.q);
  const [seen, setSeen] = useState(params.q);
  if (params.q !== seen) {
    setSeen(params.q);
    if (params.q !== sent) {
      setText(params.q ?? "");
      setSent(params.q);
    }
  }
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const q = text.trim().slice(0, SEARCH_MAX) || undefined;
    if (q === params.q) return;
    const timer = window.setTimeout(() => {
      setSent(q);
      router.replace(fantasyHref(params, { q, all: false, player: undefined }), { scroll: false });
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text, params, router]);
  return (
    // From 1024px it flexes between 9 and 15rem, so the league settings keep their place on the line.
    <div className="flex w-full flex-col gap-1 sm:w-48 lg:w-auto lg:max-w-60 lg:min-w-0 lg:flex-1 lg:basis-36">
      <label htmlFor={id} className="text-xs font-semibold text-muted">Search players</label>
      <span className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted" />
        <input
          ref={input}
          id={id}
          type="search"
          value={text}
          maxLength={SEARCH_MAX}
          autoComplete="off"
          spellCheck={false}
          placeholder="Name"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape" && text) { e.preventDefault(); setText(""); } }}
          // The browser's own clear button is hidden (globals.css): ours below is the site's drawn cross.
          className="h-10 w-full min-w-0 border-[1.5px] border-rule-strong bg-surface pr-9 pl-8 text-sm font-semibold
            text-ink transition-colors duration-150 placeholder:font-normal placeholder:text-muted hover:bg-ground
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
        {text ? (
          <button type="button" aria-label="Clear search" title="Clear search"
                  onClick={() => { setText(""); input.current?.focus(); }}
                  className="absolute top-1/2 right-1 flex size-8 -translate-y-1/2 items-center justify-center text-muted
                    transition-colors duration-150 hover:text-ink focus-visible:outline-2
                    focus-visible:outline-offset-[-2px] focus-visible:outline-focus">
            <CrossIcon className="size-3.5" />
          </button>
        ) : null}
      </span>
    </div>
  );
}

function LeagueSelect({ label, value, options, onChange, wide = false }: {
  label: string; value: number; options: number[]; onChange: (value: number) => void; wide?: boolean;
}) {
  return (
    <div className={wide ? "lg:w-[4.75rem]" : "lg:w-16"}>
      <Select label={label} value={value} onChange={(v) => onChange(Number(v))}>
        {options.map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </Select>
    </div>
  );
}
