"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { ChevronIcon } from "@/components/icons";
import { Select } from "@/components/round-picker";
import type { FantasySeason } from "@/lib/api";
import {
  FANTASY_LIMITS, POSITIONS, fantasyHref, roundLabel, type FantasyParams, type FantasySort,
} from "@/lib/fantasy";

const SORT_LABELS: Record<FantasySort, string> = {
  avg: "Season average", total: "Total", vorp: "VORP", af: "AF projection",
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
  const rounds = [...(seasons.find((s) => s.season === season)?.rounds ?? [round])].sort((a, b) => b - a);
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
          {rounds.map((r) => (
            <option key={r.round_number} value={r.round_number}>{r.round_name}</option>
          ))}
        </Select>
      </div>
    </div>
  );
}

const segment =
  "-ml-[1.5px] flex h-10 items-center border-[1.5px] border-rule-strong px-3.5 text-sm font-semibold first:ml-0 " +
  "transition-colors duration-150 focus-visible:relative focus-visible:z-[1]";
const segmentState = (on: boolean) => (on ? "bg-ink text-ground" : "bg-surface text-ink hover:bg-ground");

/**
 * The board's controls: the view switch and position filter (links), the sort and the draft league's settings
 * (native selects). Every choice lives in the URL. Below lg the league settings fold into a disclosure.
 */
export function FantasySettings({ params, af = true }: {
  params: FantasyParams;
  /** Whether the board has AFL Fantasy's projections (without them there's no AF sort to offer). */
  af?: boolean;
}) {
  const go = useNavigate(params);
  const [open, setOpen] = useState(false);
  const panel = useId();
  const { leagueSize, def, mid, ruc, fwd, bench } = params;
  const league = `${leagueSize} teams, ${def}-${mid}-${ruc}-${fwd}, bench ${bench}`;

  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-y border-rule py-2.5 sm:gap-x-6">
      <nav aria-label="Fantasy views" className="flex">
        {(["rankings", "round"] as const).map((view) => (
          <Link key={view} href={fantasyHref(params, { view, player: undefined })} scroll={false}
                aria-current={params.view === view ? "true" : undefined}
                className={`${segment} ${segmentState(params.view === view)}`}>
            {view === "rankings" ? "Rankings" : "This round"}
          </Link>
        ))}
      </nav>
      {params.view === "rankings" ? (
        <>
          <div role="group" aria-labelledby={`${panel}-position`} className="flex flex-col gap-1">
            <span id={`${panel}-position`} className="text-xs font-semibold text-muted">Position</span>
            <div className="flex">
              {POSITIONS.map((position) => (
                <Link key={position}
                      href={fantasyHref(params, { position, all: false, player: undefined })}
                      scroll={false}
                      aria-current={params.position === position ? "true" : undefined}
                      className={`${segment} min-w-12 justify-center ${segmentState(params.position === position)}`}>
                  {position === "ALL" ? "All" : position}
                </Link>
              ))}
            </div>
          </div>
          <div className="w-[11.5rem]">
            <Select label="Sort" value={!af && params.sort === "af" ? "avg" : params.sort}
                    onChange={(v) => go({ sort: v as FantasySort })}>
              {(Object.keys(SORT_LABELS) as FantasySort[]).filter((s) => af || s !== "af").map((s) => (
                <option key={s} value={s}>{SORT_LABELS[s]}</option>
              ))}
            </Select>
          </div>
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
            className={`${open ? "grid" : "hidden"} w-full grid-cols-3 gap-2 sm:grid-cols-6 lg:ml-auto lg:flex
              lg:w-auto lg:gap-3`}
          >
            <LeagueSelect label="Teams" value={params.leagueSize} options={steps("leagueSize")}
                          wide onChange={(v) => go({ leagueSize: v })} />
            <LeagueSelect label="DEF" value={params.def} options={steps("def")} onChange={(v) => go({ def: v })} />
            <LeagueSelect label="MID" value={params.mid} options={steps("mid")} onChange={(v) => go({ mid: v })} />
            <LeagueSelect label="RUC" value={params.ruc} options={steps("ruc")} onChange={(v) => go({ ruc: v })} />
            <LeagueSelect label="FWD" value={params.fwd} options={steps("fwd")} onChange={(v) => go({ fwd: v })} />
            <LeagueSelect label="Bench" value={params.bench} options={steps("bench")}
                          onChange={(v) => go({ bench: v })} />
          </div>
        </>
      ) : null}
    </div>
  );
}

function LeagueSelect({ label, value, options, onChange, wide = false }: {
  label: string; value: number; options: number[]; onChange: (value: number) => void; wide?: boolean;
}) {
  return (
    <div className={wide ? "lg:w-[5.5rem]" : "lg:w-[4.5rem]"}>
      <Select label={label} value={value} onChange={(v) => onChange(Number(v))}>
        {options.map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </Select>
    </div>
  );
}
