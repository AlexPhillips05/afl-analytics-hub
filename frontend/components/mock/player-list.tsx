"use client";

import { type ReactNode, useMemo, useRef, useState } from "react";

import { ClubSwatch } from "@/components/club-swatch";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { StarIcon } from "@/components/icons";
import { button, rowButton } from "@/components/mock/buttons";
import { LeavingRow } from "@/components/mock/leaving-row";
import { useLeaving, withLeaving } from "@/components/mock/use-leaving";
import { Select } from "@/components/round-picker";
import { SEGMENT, segmentState } from "@/components/segmented";
import { formatVorp, matchesSearch, POSITIONS, shortName, type FantasyPosition } from "@/lib/fantasy";
import { byeLabel, type Byes } from "@/lib/byes";
import type { ByeLoad } from "@/lib/mock/byes";
import { adpOf } from "@/lib/adp";
import type { MockDraft, StartSort } from "@/lib/mock/types";
import { type MockSort, type MockView, shownAdp, sortAvailable } from "@/lib/mock/view";
import { team as clubFor } from "@/lib/teams";

/** Rows drawn at first and added by Show more: the list redraws with every pick. */
const PAGE = 60;
const sorts = (season: number, adp: boolean): { id: MockSort; label: string }[] => [
  { id: "market", label: "Market rank" }, { id: "avg", label: "Proj avg" }, { id: "last", label: `${season - 1} avg` },
  { id: "vorp", label: "VORP" },
  ...(adp ? [{ id: "adp" as const, label: "ADP" }] : []), { id: "list", label: "My list" },
];
const idOf = (r: { player_id: string }) => r.player_id;
const figure = (n: number | null | undefined) => (n == null ? "–" : n.toFixed(1));

/** Who is left, with search, position filter and sort. `canDraft` is off when it isn't the user's pick. */
export function PlayerList({ draft, view, listOrder, canDraft, readOnly, byes, loads, showByes, onShowByes, startSort = "market", onDraft, onQueue }: {
  draft: MockDraft; view: MockView; listOrder: string[] | null; canDraft: boolean; readOnly: boolean;
  /** The order it opens in, chosen in setup. */
  startSort?: StartSort;
  /** Each club's byes to come (empty: no switch), and how many of the user's side are off each bye round. */
  byes: Byes; loads: ByeLoad[]; showByes: boolean; onShowByes: (on: boolean) => void;
  onDraft: (id: string) => void; onQueue: (id: string) => void;
}) {
  // `order` is what the computer teams draft by: a platform's own ADP is the one shown.
  const { season, order, queue } = draft;
  const leaving = useLeaving(draft, view.available, idOf);
  const section = useRef<HTMLElement>(null);
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState<FantasyPosition>("ALL");
  const [sort, setSort] = useState<MockSort>(startSort === "list" && listOrder === null ? "market" : startSort);
  const [limit, setLimit] = useState(PAGE);
  const adp = useMemo(() => shownAdp(view.available, order), [view, order]);
  const rows = useMemo(() => sortAvailable(withLeaving(view.available, leaving), sort, listOrder, adp?.id)
    .filter((r) => (position === "ALL" || r.positions.includes(position)) && matchesSearch(r.name, search)),
  [view, leaving, sort, listOrder, adp, position, search]);
  const mine = new Map(loads.map((l) => [l.round, l.off.length]));
  /** "Bye 14 · have 3": the user already has three players off that round (the worst, if his club has two byes). */
  const byeText = (club: string) => {
    const label = showByes ? byeLabel(byes[club]) : null;
    const have = Math.max(0, ...(byes[club] ?? []).map((r) => mine.get(r) ?? 0));
    return label === null || have === 0 ? label : <>{label} · <span className="sr-only">you </span>have {have}</>;
  };
  const gone = new Map(leaving.map((l) => [l.id, l.team]));
  const head = "h-8 border-b-[3px] border-rule-strong bg-ground px-1 text-xs font-semibold whitespace-nowrap text-muted";
  const cell = "border-b border-rule px-1 text-right text-sm whitespace-nowrap tabular-nums";
  const extra = "hidden sm:table-cell";   // no room on a phone
  /** A column head that sorts by it, best first (as the Sort by select). */
  const sortHead = (id: MockSort, label: ReactNode, className: string, title?: string) => (
    <th scope="col" aria-sort={sort === id ? (id === "market" || id === "adp" ? "ascending" : "descending") : undefined}
        className={`${head} text-right ${className}`}>
      <button type="button" title={title} onClick={() => setSort(id)}
              className={`h-8 cursor-pointer whitespace-nowrap transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${sort === id ? "text-ink" : ""}`}>
        {label}{sort === id ? <span aria-hidden="true" className="ml-0.5 text-[0.625rem]">{id === "market" || id === "adp" ? "▲" : "▼"}</span> : null}
      </button>
    </th>
  );
  return (
    <section ref={section} tabIndex={-1} aria-label="Players" className="outline-none flex min-h-96 flex-col gap-2 lg:min-h-0">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-32 grow flex-col gap-1 text-xs font-semibold text-muted">
          Search players
          <input type="search" value={search} placeholder="Name" autoComplete="off" onChange={(e) => setSearch(e.target.value)}
                 className="h-10 w-full border-[1.5px] border-rule-strong bg-surface px-3 text-sm font-semibold text-ink" />
        </label>
        <Select label="Sort by" value={sort} onChange={(v) => setSort(v as MockSort)}>
          {sorts(season, adp !== undefined).filter((s) => s.id !== "list" || listOrder !== null).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </Select>
        <div role="group" aria-label="Position" className="flex">
          {POSITIONS.map((p) => (
            <button key={p} type="button" aria-pressed={position === p} onClick={() => setPosition(p)}
                    className={`${SEGMENT} ${segmentState(position === p)}`}>{p === "ALL" ? "All" : p}</button>
          ))}
        </div>
      </div>
      {/* relative: or the sr-only labels inside, which are absolute, would stretch the page. */}
      <div className="relative min-h-0 overflow-auto">
        <table className="w-full border-separate border-spacing-0">
          <thead className="sticky top-0 z-[1]">
            <tr>
              {sortHead("market", "Rank", "pl-0")}
              <th scope="col" className={`${head} w-full text-left`}>
                <span className="flex items-center gap-3">
                  Player
                  {Object.keys(byes).length > 0 ? (
                    <button type="button" onClick={() => onShowByes(!showByes)}
                            className={`h-8 cursor-pointer underline transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${showByes ? "text-ink" : ""}`}>
                      {showByes ? "Hide byes" : "Show byes"}
                    </button>
                  ) : null}
                </span>
              </th>
              {sortHead("avg", <>Proj<span className="hidden sm:inline"> avg</span></>, "", "Our projected average for the season")}
              {sortHead("last", `${season - 1} avg`, extra)}
              {adp ? sortHead("adp", "ADP", extra, `Average draft position on ${adp.label}`) : null}
              {sortHead("vorp", "VORP", "")}
              <th scope="col" className={`${head} text-right`}><span className="sr-only">Queue and draft</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((r) => {
              const taker = gone.get(r.player_id);
              if (taker !== undefined) {                     // just drafted: who by, then the row folds shut
                return (
                  <tr key={r.player_id} data-leaving={r.name} aria-hidden="true">
                    <td colSpan={adp ? 7 : 6} className="p-0">
                      <LeavingRow draft={draft} name={r.name} club={r.team} position={view.positions.get(r.player_id)?.[0]} taker={taker} />
                    </td>
                  </tr>
                );
              }
              const queued = queue.includes(r.player_id);
              return (
                <tr key={r.player_id} data-player={r.name} className="h-14">
                  <td className={`${cell} pl-0`}>{view.rank.get(r.player_id)}</td>
                  <th scope="row" className="border-b border-rule px-1.5 py-1 text-left text-sm font-semibold">
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span aria-hidden="true" title={r.name}>{shortName(r.name, 16)}</span>
                      <span className="sr-only">{r.name}</span>
                      {(view.tags.get(r.player_id) ?? []).map((t) => (
                        <span key={t} data-tag title="Best left for a slot you still have open, by VORP"
                              className="cond px-1 text-xs leading-4 whitespace-nowrap ring-[1.5px] ring-rule-strong ring-inset">{t}</span>
                      ))}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1">
                      <span title={clubFor(r.team).name} className="flex"><ClubSwatch club={clubFor(r.team)} small /></span>
                      <span className="sr-only">{clubFor(r.team).name}</span>
                      <FantasyPositionTags positions={r.positions} />
                      {showByes ? <span data-bye="" className="text-xs leading-4 font-normal whitespace-nowrap text-muted tabular-nums">{byeText(r.team)}</span> : null}
                    </span>
                  </th>
                  <td className={cell}>{figure(r.expected_rest_avg ?? r.expected_season_avg)}</td>
                  <td className={`${cell} ${extra}`}>{figure(r.last_season_avg)}</td>
                  {adp ? <td className={`${cell} ${extra}`}>{figure(adpOf(r, adp.id))}</td> : null}
                  <td className={cell}>{formatVorp(r.vorp)}</td>
                  <td className="border-b border-rule pl-1">
                    <span className="flex justify-end gap-1">
                      <button type="button" className={`${rowButton} w-9`} disabled={readOnly} aria-pressed={queued}
                              aria-label={`${queued ? "Remove from queue" : "Queue"}: ${r.name}`}
                              onClick={() => onQueue(r.player_id)}><StarIcon filled={queued} /></button>
                      <button type="button" className={`${rowButton} px-2.5`} disabled={readOnly || !canDraft || leaving.length > 0}   // not while rows are moving under the pointer
                              aria-label={`Draft: ${r.name}`}
                              onClick={() => {
                                onDraft(r.player_id);
                                section.current?.focus({ preventScroll: true });   // his row, and its button, are gone
                              }}>Draft</button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="py-6 text-sm text-muted">No players left match.</p> : null}
        {rows.length > limit ? (
          <button type="button" className={`${button} my-3`} onClick={() => setLimit(limit + PAGE)}>Show more</button>
        ) : null}
      </div>
    </section>
  );
}
