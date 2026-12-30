"use client";

import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { ChevronIcon, ExportIcon } from "@/components/icons";
import { PlayerSearch } from "@/components/player-search";
import { Select } from "@/components/round-picker";
import { ICON_ACTION, SEGMENT, segmentState } from "@/components/segmented";
import type { FantasySeason } from "@/lib/api";
import {
  FANTASY_LIMITS, POSITIONS, fantasyExportHref, fantasyHref, listHref, roundLabel, type FantasyParams, type FantasySort,
  type VorpBasis,
} from "@/lib/fantasy";

const SORT_LABELS: Record<FantasySort, string> = {
  avg: "Season average", total: "Total", vorp: "VORP", last: "Last season", hundred: "100+ chance",
  games: "Games", next: "Next game",
};

function steps(name: keyof typeof FANTASY_LIMITS): number[] {
  const { min, max, step } = FANTASY_LIMITS[name];
  return Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
}

function useNavigate(params: FantasyParams, hrefFor: typeof fantasyHref = fantasyHref) {
  const router = useRouter();
  return (overrides: Partial<FantasyParams>) => router.push(hrefFor(params, overrides), { scroll: false });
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

const segment = SEGMENT;

/**
 * The board's controls: the view switch and position filter (links), the sort and the draft league's settings
 * (native selects). Every choice lives in the URL. Below lg the league settings fold into a disclosure.
 */
export function FantasySettings({ params, leagueOnly = false, label = "League settings", open: openProp, onOpenChange,
  panelClassName = "" }: {
  params: FantasyParams;
  /** Only the league settings, linking within the pre-draft list page (a flag, not a function: this client
   * component is rendered from server pages, and functions can't cross that boundary). */
  leagueOnly?: boolean;
  /** The disclosure's name below 1024px (the pre-draft list folds its own controls in too: "List settings"). */
  label?: string;
  /** Controlled disclosure, for a parent that folds more controls in with the league settings. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Extra classes on the settings panel (the pre-draft list orders it after its folded controls on phones). */
  panelClassName?: string;
}) {
  const go = useNavigate(params, leagueOnly ? listHref : fantasyHref);
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (next: (o: boolean) => boolean) => {
    const value = next(open);
    if (onOpenChange) onOpenChange(value);
    else setOpenState(value);
  };
  const panel = useId();
  const { leagueSize, def, mid, ruc, fwd, flex, bench } = params;
  const league = `${leagueSize} teams, ${def}-${mid}-${ruc}-${fwd}${flex > 0 ? ` +${flex} FLEX` : ""}, INT ${bench}`
    + (params.basis === "game" ? ", VORP per game played" : "");
  // Draft mode sorts only by avg, total or vorp: any other sort shows as vorp (what the board uses).
  const draftSorts: FantasySort[] = ["avg", "total", "vorp", "last"];
  const sortOptions = params.draft ? draftSorts : (Object.keys(SORT_LABELS) as FantasySort[]);
  const effectiveSort: FantasySort = params.draft && !draftSorts.includes(params.sort) ? "vorp" : params.sort;

  const leagueControls = (
    <>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen((o) => !o)}
          className={`flex h-10 items-center gap-2 text-sm font-semibold transition-colors duration-150 lg:hidden ${
            open ? "text-ink" : "text-muted hover:text-ink"
          }`}
        >
          {label}
          <span className="hidden font-normal text-muted sm:inline">{league}</span>
          <ChevronIcon className={`size-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
        <div
          id={panel}
          role="group"
          aria-label={label}
          className={`${open ? "grid" : "hidden"} w-full grid-cols-4 gap-2 sm:grid-cols-9 lg:flex
            lg:w-full lg:gap-3 ${panelClassName}`}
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
          <div className="col-span-4 sm:col-span-3 lg:w-[11rem]">
            <Select label="VORP basis" value={params.basis} onChange={(v) => go({ basis: v as VorpBasis })}>
              <option value="round">Per round</option>
              <option value="game">Per game played</option>
            </Select>
          </div>
        </div>
    </>
  );

  if (leagueOnly) {
    // The pre-draft list draws these on its own toolbar strip.
    return leagueControls;
  }

  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-y border-rule py-2.5 sm:gap-x-6">
      <nav aria-labelledby={`${panel}-view`} className="flex flex-col gap-1">
        <span id={`${panel}-view`} className="text-xs font-semibold text-muted">View</span>
        <div className="flex">
          {(["rankings", "round"] as const).map((view) => (
            <Link key={view} href={fantasyHref(params, { view, player: undefined, q: undefined })} scroll={false}
                  aria-current={params.view === view ? "true" : undefined}
                  className={`${segment} ${segmentState(params.view === view)}`}>
              {view === "rankings" ? "Season" : "This round"}
            </Link>
          ))}
        </div>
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
              <PlayerSearch q={params.q} hrefFor={(q) => fantasyHref(params, { q, all: false, player: undefined })}
                        className={RANKINGS_SEARCH_CLASS} />
            </>
          ) : null}
        </>
      ) : null}
      {params.view === "rankings" ? (
        <>
          {/* Off | On under a "Draft mode" label, so the state reads at a glance. Turning it on sorts by VORP;
              turning it off keeps the sort. */}
          <div role="group" aria-labelledby={`${panel}-draft`} className="flex flex-col gap-1">
            <span id={`${panel}-draft`} className="text-xs font-semibold text-muted">Draft mode</span>
            <div className="flex">
              {([false, true] as const).map((on) => (
                <Link key={String(on)}
                      href={fantasyHref(params, {
                        draft: on, all: false, player: undefined,
                        sort: on && !params.draft ? "vorp" : params.sort,
                      })}
                      scroll={false}
                      aria-current={params.draft === on ? "true" : undefined}
                      className={`${segment} min-w-11 justify-center ${segmentState(params.draft === on)}`}>
                  {on ? "On" : "Off"}
                </Link>
              ))}
            </div>
          </div>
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
          {/* Each club's bye beside its players' positions, with draft mode on or off. */}
          <div role="group" aria-labelledby={`${panel}-byes`} className="flex flex-col gap-1">
            <span id={`${panel}-byes`} className="text-xs font-semibold text-muted">Byes</span>
            <div className="flex">
              {([undefined, true] as const).map((on) => (
                <Link key={String(on)} href={fantasyHref(params, { byes: on })} scroll={false}
                      aria-current={params.byes === on ? "true" : undefined}
                      className={`${segment} min-w-11 justify-center ${segmentState(params.byes === on)}`}>
                  {on ? "On" : "Off"}
                </Link>
              ))}
            </div>
          </div>
          <PlayerSearch q={params.q} hrefFor={(q) => fantasyHref(params, { q, all: false, player: undefined })}
                        className={RANKINGS_SEARCH_CLASS} />
          {params.draft ? null : (
            <a href={fantasyExportHref(params)} download aria-label="Export CSV" title="Export CSV" className={ICON_ACTION}><ExportIcon /></a>
          )}
          {leagueControls}
        </>
      ) : null}
    </div>
  );
}

// From 1024px it flexes between 9 and 15rem, so the league settings keep their place on the line.
const RANKINGS_SEARCH_CLASS = "w-full sm:w-48 lg:w-auto lg:max-w-60 lg:min-w-0 lg:flex-1 lg:basis-36";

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
