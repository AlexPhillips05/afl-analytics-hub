"use client";

import { type ReactNode, useMemo, useState } from "react";

import { ClubLineChart, type Hover } from "@/components/club-line-chart";
import { ClubSwatch } from "@/components/club-swatch";
import { SeasonSelect } from "@/components/season-select";
import { SEGMENT, segmentState } from "@/components/segmented";
import type { ChanceKey, LadderChances } from "@/lib/api";
import { chanceAxis, chanceColumns, contenders, latest, type Measure, MEASURES, rankBy } from "@/lib/chances";
import { chance } from "@/lib/ladder";
import { lineColours } from "@/lib/ratings";
import { team as clubFor } from "@/lib/teams";

/**
 * The Season chances body: intro, Clubs (Show all / Clear all), the measure switch and the season, then the chart beside
 * the clubs' chances at the season's latest point (below it on phones). The eight likeliest premiers start picked. The
 * measure is kept in the URL without a page load.
 */
export function ChancesView({ chances, seasons, initialMeasure, intro }: {
  chances: LadderChances; seasons: number[]; initialMeasure: Measure; intro: ReactNode;
}) {
  const [measure, setMeasure] = useState<Measure>(initialMeasure);
  const [selected, setSelected] = useState(() => contenders(chances.teams));
  const [hover, setHover] = useState<Hover>(null);
  const colours = useMemo(() => lineColours(selected), [selected]);
  const allShown = selected.length === chances.teams.length;
  const toggle = (name: string) =>
    setSelected((now) => (now.includes(name) ? now.filter((n) => n !== name) : [...now, name]));

  function choose(next: Measure) {
    setMeasure(next);
    const url = new URL(window.location.href);
    if (next === "premier") url.searchParams.delete("measure");
    else url.searchParams.set("measure", next);
    window.history.replaceState(null, "", url);
  }

  return (
    <>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        {intro}
        <div className="flex flex-col gap-1 text-xs font-semibold text-muted">
          <span aria-hidden="true">Clubs</span>
          <button type="button" onClick={() => setSelected(allShown ? [] : rankBy(chances.teams, "premier").map((t) => t.team))}
                  className="h-10 cursor-pointer border-[1.5px] border-rule-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-ground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            {allShown ? "Clear all" : "Show all"}
          </button>
        </div>
        <div role="group" aria-label="Chance of" className="max-sm:w-full">
          <span aria-hidden="true" className="mb-1 block text-xs font-semibold text-muted">Chance of</span>
          <div className="flex">
            {MEASURES.map((m) => (
              <button key={m.key} type="button" aria-pressed={measure === m.key} onClick={() => choose(m.key)}
                      className={`${SEGMENT} cursor-pointer justify-center whitespace-nowrap max-sm:grow max-sm:px-2 ${segmentState(measure === m.key)}`}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <SeasonSelect seasons={seasons} season={chances.season} path="/ladder/chances"
                      query={measure === "premier" ? "" : `&measure=${measure}`} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(33rem,1fr)] xl:items-start">
        <div className="xl:sticky xl:top-6">
          {chances.slots.length < 2 ? (
            <div className="border-t-[3px] border-rule-strong pt-4">
              <h2 className="cond text-2xl leading-tight">No games yet</h2>
              <p className="mt-2 max-w-[48ch] text-sm leading-6 text-muted">
                The chart starts once Round 1 is played: each club&apos;s line begins at the pre-season chance listed here,
                then moves after every round.
              </p>
            </div>
          ) : (
            <Chart chances={chances} measure={measure} selected={selected} colours={colours} hover={hover}
                   onHover={setHover} onToggle={toggle} />
          )}
        </div>
        <ChancesList chances={chances} measure={measure} selected={selected} colours={colours} onToggle={toggle}
                     hovered={hover?.team ?? null} onHover={(team) => setHover(team === null ? null : { team, slot: null })} />
      </div>
    </>
  );
}

function Chart({ chances, measure, selected, colours, hover, onHover, onToggle }: {
  chances: LadderChances; measure: Measure; selected: string[]; colours: Record<string, string>;
  hover: Hover; onHover: (hover: Hover) => void; onToggle: (team: string) => void;
}) {
  const slots = useMemo(() => chances.slots.map((s) => ({ key: `${s.round}`, label: s.label })), [chances]);
  const series = useMemo(() => {
    const index = new Map(chances.slots.map((s, i) => [s.round, i]));
    return chances.teams.map((t) => ({
      team: t.team, points: t.points.map((p) => ({ slot: index.get(p.round)!, value: p[measure] })),
    }));
  }, [chances, measure]);
  const axis = useMemo(() => chanceAxis(Math.max(...series.flatMap((s) => s.points.map((p) => p.value)))), [series]);
  const { phrase, label } = MEASURES.find((m) => m.key === measure)!;
  const [first] = rankBy(chances.teams, measure);
  return (
    <ClubLineChart
      label={`Chance of ${phrase} by round, ${chances.season}. Highest now: ${clubFor(first.team).name} ${chance(latest(first)[measure])}.`}
      slots={slots} series={series} axis={axis} yTitle={`Chance of ${phrase}`} selected={selected} colours={colours}
      hover={hover} onHover={onHover} onToggle={onToggle}
      tooltip={(name, slot) => {
        const point = chances.teams.find((t) => t.team === name)!.points.find((p) => p.round === chances.slots[slot].round)!;
        return (
          <>
            <p className="font-semibold">{clubFor(name).name}</p>
            <p className="text-muted">
              {chances.slots[slot].name} ·{" "}
              <span className="cond marker-edge bg-marker px-1 text-base text-marker-ink">{chance(point[measure])}</span>{" "}
              {label.toLowerCase() === "premiers" ? "flag" : label}
            </p>
          </>
        );
      }}
    />
  );
}

/** Every club's chance of each finals stage at the latest point, ranked by the measure on the chart. A club's button
 *  adds or removes its line; the top club's chance of that measure is on fluoro. */
function ChancesList({ chances, measure, selected, colours, onToggle, hovered, onHover }: {
  chances: LadderChances; measure: Measure; selected: string[]; colours: Record<string, string>;
  onToggle: (team: string) => void; hovered: string | null; onHover: (team: string | null) => void;
}) {
  const columns = chanceColumns(chances.finals_spots);
  const teams = rankBy(chances.teams, measure);
  const shown = (key: ChanceKey) => key === measure;
  return (
    <div>
      <table className="w-full border-collapse text-sm tabular-nums">
        <caption className="sr-only">Each club&apos;s chance of each finals stage, {chances.slots.at(-1)!.name.toLowerCase()}</caption>
        <thead>
          <tr className="border-b text-xs font-semibold tracking-wide text-muted uppercase">
            <th scope="col" className="pb-2 text-left">Club</th>
            {columns.map((c) => (
              <th key={c.key} scope="col" title={c.title} aria-sort={shown(c.key) ? "descending" : undefined}
                  className={`pb-2 pl-1 text-right whitespace-nowrap max-sm:text-[0.625rem] max-sm:tracking-normal ${shown(c.key) ? "text-ink" : ""}`}>
                {c.label}
              </th>
            ))}
            <th aria-hidden="true" className="w-3.5" />
          </tr>
        </thead>
        <tbody>
          {teams.map((t, i) => {
            const club = clubFor(t.team);
            const on = selected.includes(t.team);
            return (
              <tr key={t.team} data-club={t.team} data-hovered={hovered === t.team ? "true" : undefined}
                  onPointerEnter={() => onHover(t.team)} onPointerLeave={() => onHover(null)} onClick={() => onToggle(t.team)}
                  className="cursor-pointer border-b transition-colors duration-150 hover:bg-surface data-hovered:bg-surface">
                <th scope="row" className="font-normal">
                  <button type="button" aria-pressed={on} onFocus={() => onHover(t.team)} onBlur={() => onHover(null)}
                          aria-label={`${club.name}: ${on ? "on" : "not on"} the chart`}
                          className="flex cursor-pointer items-center gap-2 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
                    <ClubSwatch club={club} compactOnPhone />
                    <span className={`hidden whitespace-nowrap sm:inline ${on ? "font-semibold" : ""}`}>{club.short}</span>
                  </button>
                </th>
                {columns.map((c) => {
                  const text = chance(latest(t)[c.key]);
                  return (
                    <td key={c.key} className={`pl-1 text-right whitespace-nowrap max-sm:text-xs ${shown(c.key) ? "cond text-lg max-sm:text-base" : "text-muted"}`}>
                      {shown(c.key) && i === 0 ? (
                        <span data-top-chance="" className="marker-edge bg-marker px-1 text-marker-ink">{text}</span>
                      ) : text}
                    </td>
                  );
                })}
                <td aria-hidden="true" className="pl-2">
                  <span className="block h-6 w-1.5"
                        style={on ? { background: colours[t.team], boxShadow: "0 0 0 1px var(--field-edge)" } : undefined} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
