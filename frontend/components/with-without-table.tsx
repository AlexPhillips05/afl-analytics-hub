"use client";

import { Fragment, useState } from "react";

import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { ChevronIcon } from "@/components/icons";
import Link from "@/components/link";
import { PIN_EDGE } from "@/components/pin-edge";
import { SortArrow } from "@/components/sort-arrow";
import { TopScrollbar } from "@/components/top-scrollbar";
import type { WithWithoutBoard, WithWithoutRow } from "@/lib/api";
import { shortName } from "@/lib/fantasy";
import { team } from "@/lib/teams";
import {
  activeDir, activeSort, departure, percent, shareChange, shareColumns, shareOf, type ShareSort, signed, sortRows, withWithoutHref,
  type WithWithoutParams, type WithWithoutSort,
} from "@/lib/with-without";

const label = "align-bottom text-xs font-semibold tracking-wide uppercase text-muted";
const head = `border-b border-rule pb-2 whitespace-nowrap ${label}`;
const cell = "border-b border-rule py-2 align-middle";
const PAD = "pl-3 sm:pl-5";
const num = `${cell} ${PAD} text-right tabular-nums whitespace-nowrap`;
const SHARE_HEAD: Record<ShareSort, string> = { cba: "Centre bounces", kickins: "Kick-ins", ruck: "Ruck contests" };

function SortHead({ sort, text, params, className }: {
  sort: WithWithoutSort; text: string; params: WithWithoutParams; className: string;
}) {
  const on = activeSort(params) === sort;
  const dir = activeDir(params);
  const next = on ? (dir === "desc" ? "asc" : "desc") : sort === "player" ? "asc" : "desc";
  return (
    <th scope="col" aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : undefined} className={`${head} ${className}`}>
      <Link href={withWithoutHref(params, { sort, dir: next })} scroll={false}
            className="hover:text-ink focus-visible:outline-2 focus-visible:outline-focus">
        {text}{on ? <SortArrow dir={dir} /> : null}
      </Link>
    </th>
  );
}

/** The games behind "without", newest first, under both averages: they are off the screen on a phone. */
function Games({ row, subject, missing, seasons }: { row: WithWithoutRow; subject: string; missing: string; seasons: boolean }) {
  const more = row.without.games - row.without_games.length;
  const shares = (["cba", "kickins", "ruck"] as const).filter((s) =>
    (shareOf(row.together, s) ?? 0) >= 0.005 || row.without_games.some((g) => (shareOf(g, s) ?? 0) >= 0.005));
  const small = "py-1 pl-4 text-right tabular-nums";
  return (
    <div className="flex max-w-[34rem] flex-col gap-1 py-2 text-xs max-sm:w-[calc(100vw-3.5rem)]">
      <table className="w-full">
        <caption className="pb-1 text-left font-semibold">{`${subject}’s games without ${missing}`}</caption>
        <thead className="text-muted">
          <tr>
            <th scope="col" className="py-1 text-left font-semibold">Game</th>
            <th scope="col" className={`${small} font-semibold`}>Score</th>
            {shares.map((s) => <th key={s} scope="col" className={`${small} font-semibold`}>{SHARE_HEAD[s]}</th>)}
          </tr>
        </thead>
        <tbody>
          {row.without_games.map((g) => {
            const club = team(g.opponent);
            return (
              <tr key={`${g.season}-${g.round}`}>
                <th scope="row" className="py-1 text-left font-normal whitespace-nowrap">
                  {`${seasons ? `${g.season} ` : ""}${g.round} v `}
                  <span className="sm:hidden" aria-hidden="true">{club.code}</span>
                  <span className="max-sm:sr-only">{club.short}</span>
                </th>
                <td className={`${small} font-semibold`}>{g.fantasy ?? "—"}</td>
                {shares.map((s) => <td key={s} className={small}>{percent(shareOf(g, s))}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-muted">
        {more > 0 ? `The latest ${row.without_games.length} of ${row.without.games} games. ` : ""}
        {`Average ${row.without.avg.toFixed(1)} without him, ${row.together.avg.toFixed(1)} with him.`}
      </p>
    </div>
  );
}

/** A group's name over a hairline as wide as its columns, so it reads as theirs. */
const Group = ({ children }: { children: React.ReactNode }) => (
  <span className="block border-b border-rule pb-1">{children}</span>
);

/** One row per teammate. In "One player" the figures are the chosen player's, with and without that teammate. */
export function WithWithoutTable({ board, params }: { board: WithWithoutBoard; params: WithWithoutParams }) {
  const [open, setOpen] = useState<string | null>(null);
  const benefits = board.view === "benefits";
  const shares = shareColumns(board.rows);
  const group = `${label} ${PAD} pb-1 text-right whitespace-nowrap`;
  const column = `${PAD} text-right`;
  return (
    <TopScrollbar edge="-mx-4 sm:mx-0" className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
      <table className="w-full max-w-[72rem] border-separate border-spacing-0 text-sm">
        <caption className="sr-only">
          {benefits ? `${board.player.name}’s teammates with and without him` : `${board.player.name} with and without each teammate`}
        </caption>
        <thead>
          <tr>
            <td className={`sticky left-0 z-[2] bg-ground ${PIN_EDGE}`} />
            <th scope="colgroup" colSpan={2} className={group}><Group>Points</Group></th>
            {shares.length ? <th scope="colgroup" colSpan={shares.length} className={group}><Group>Share, with → without</Group></th> : null}
            <th scope="colgroup" colSpan={2} className={group}><Group>Average</Group></th>
            <th scope="colgroup" colSpan={2} className={group}><Group>Games</Group></th>
          </tr>
          <tr>
            <SortHead sort="player" text={benefits ? "Player" : "Without"} params={params}
                      className={`sticky left-0 z-[2] bg-ground pr-1 text-left ${PIN_EDGE}`} />
            <SortHead sort="diff" text="Diff" params={params} className={column} />
            <SortHead sort="likely" text="Likely to last" params={params}
                      className={`${column} max-sm:min-w-[5.5rem] max-sm:whitespace-normal`} />
            {shares.map((s) => <SortHead key={s} sort={s} text={SHARE_HEAD[s]} params={params} className={`${column} max-sm:whitespace-normal`} />)}
            <SortHead sort="with" text="With" params={params} className={column} />
            <SortHead sort="without" text="Without" params={params} className={column} />
            <SortHead sort="gameswith" text="With" params={params} className={column} />
            <SortHead sort="games" text="Without" params={params} className={column} />
          </tr>
        </thead>
        <tbody>
          {sortRows(board.rows, params).map((r) => {
            const shown = open === r.player_id;
            const id = `games-${r.player_id}`;
            const [subject, missing] = benefits ? [r.name, board.player.name] : [board.player.name, r.name];
            const { together, without } = r;
            const gone = departure(r);
            return (
              <Fragment key={r.player_id}>
                {/* The whole row toggles; the button is its keyboard and screen reader handle (its click bubbles here). */}
                <tr data-player={r.player_id} onClick={() => setOpen(shown ? null : r.player_id)} className="group cursor-pointer">
                  <th scope="row" className={`${cell} sticky left-0 z-[1] bg-ground pr-1 text-left font-semibold ${PIN_EDGE}`}>
                    <button type="button" aria-expanded={shown} aria-controls={shown ? id : undefined}
                            title={`Games without ${missing}`}
                            className="flex min-h-7 items-center gap-2 text-left whitespace-nowrap group-hover:underline
                              focus-visible:outline-2 focus-visible:outline-focus pointer-coarse:min-h-10">
                      <ChevronIcon className={`size-3 shrink-0 text-muted transition-transform duration-150 ${
                        shown ? "" : "-rotate-90"}`} />
                      <span className="flex flex-col sm:hidden" aria-hidden="true">
                        {shortName(r.name)}
                        <span className="mt-0.5 flex items-center gap-1.5 text-xs font-normal text-muted">
                          {r.positions.length ? <FantasyPositionTags positions={r.positions} /> : null}
                          {`${without.games} games`}
                        </span>
                        {gone ? <span className="text-xs font-normal text-muted">{gone}</span> : null}
                      </span>
                      <span className="max-sm:sr-only">{r.name}</span>
                      {r.positions.length ? <span className="max-sm:hidden"><FantasyPositionTags positions={r.positions} /></span> : null}
                      {gone ? <span className="text-xs font-normal text-muted max-sm:sr-only">{gone}</span> : null}
                    </button>
                  </th>
                  <td className={`${num} text-muted`}>{signed(r.diff)}</td>
                  <td className={`${num} font-semibold`}>{signed(r.likely)}</td>
                  {shares.map((s) => <td key={s} className={num}>{shareChange(shareOf(together, s), shareOf(without, s))}</td>)}
                  <td className={num}>{together.avg.toFixed(1)}</td>
                  <td className={num}>{without.avg.toFixed(1)}</td>
                  <td className={num}>{together.games}</td>
                  <td className={num}>{without.games}</td>
                </tr>
                {shown ? (
                  <tr id={id}>
                    <td colSpan={shares.length + 7} className="border-b border-rule bg-surface p-0">
                      <div className="sticky left-0 w-fit px-3">
                        <Games row={r} subject={subject} missing={missing} seasons={board.first_season !== board.season} />
                      </div>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </TopScrollbar>
  );
}
