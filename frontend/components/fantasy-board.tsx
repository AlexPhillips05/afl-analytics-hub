import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import { FantasyPlayerPanel, type PanelDetail, panelId } from "@/components/fantasy-player-panel";
import { FantasyRangeBar } from "@/components/fantasy-range-bar";
import { FantasyPeriod } from "@/components/fantasy-settings";
import type { FantasyBoard, FantasyPlayerRow, FantasySeason, Source } from "@/lib/api";
import { isPale, readableTextOn } from "@/lib/color";
import {
  boardScale, dropLabel, fantasyHref, formatChance, formatVorp, PHONE_NAME_BUDGET, positionTags, roundLabel,
  shortName, sortRows, sortValue, tierCuts, tierLabel, type FantasyParams, type FantasySort, type Scale,
} from "@/lib/fantasy";
import { team as clubFor } from "@/lib/teams";

/** Rows shown before "Show all" (a position filter always shows its whole pool). */
export const BOARD_TOP = 100;

export const linkClass = "font-semibold text-ink underline";
const whole = (n: number) => Math.round(n).toLocaleString("en-AU");

const DASH = "—";

/** How positions are marked: per row when the board mixes AFL Fantasy's and ours, once for the season when every
 * position is ours (the backtest seasons), not at all when none is. */
export function fallbackMode(players: FantasyPlayerRow[]): "none" | "rows" | "season" {
  const ours = players.filter((p) => p.position_fallback).length;
  return ours === 0 ? "none" : ours === players.length ? "season" : "rows";
}

const SORT_NAMES: Record<FantasySort, string> = {
  avg: "season average", total: "season total", vorp: "VORP", af: "AFL Fantasy's projected average",
};

/** Title, status chip and subline, with the season and round selects at the right. */
export function FantasyHeader({ season, round, source, seasons, params, subline, period }: {
  season: number; round: number; source: Source; seasons: FantasySeason[]; params: FantasyParams;
  /** This round view's own subline and selects (the board's: the projection round and "After round"). */
  subline?: string; period?: ReactNode;
}) {
  const backtest = source === "backtest";
  const asOf = round === -1 ? "Pre-season projection" : `After ${roundLabel(round)}`;
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
      <div className="flex min-w-0 grow basis-full flex-col gap-2 lg:basis-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Fantasy · {season}</h1>
          <span className={`cond px-1.5 py-0.5 text-xs tracking-wider ${
            backtest ? "bg-ink text-ground" : "ring-[1.5px] ring-ink ring-inset"
          }`}>
            {backtest ? "Backtest" : "Live"}
          </span>
        </div>
        <p className="max-w-[72ch] text-sm leading-6 text-muted lg:max-w-none">
          {subline ?? `${asOf} · AFL Fantasy scoring · 2,000 simulated seasons`}.{" "}
          <Link href="/about/fantasy" className={`${linkClass} whitespace-nowrap`}>How the projections work</Link>
        </p>
      </div>
      {period ?? <FantasyPeriod params={params} seasons={seasons} season={season} round={round} />}
    </div>
  );
}

/** Whether any player on the board has AFL Fantasy's projected average (else the board drops the AF column). */
export function hasAf(board: Pick<FantasyBoard, "players">): boolean {
  return board.players.some((p) => p.af_proj_avg !== null);
}

/** Why there is no AF column: not published yet (live) or not kept (backtest seasons). */
export function afMissing(board: Pick<FantasyBoard, "season" | "source">): string {
  return board.source === "live"
    ? `AFL Fantasy hasn't published its ${board.season} projections yet`
    : `AFL Fantasy's projections weren't kept for ${board.season}`;
}

/** What the board's marks mean, in their own marks; at the board's foot, so the first screen is rows. */
export function FantasyKey({ params, board }: { params: FantasyParams; board: FantasyBoard }) {
  const item = "flex items-center gap-2";
  const fallback = fallbackMode(board.players);
  return (
    <ul aria-label="Key to the board" className="flex flex-wrap gap-x-6 gap-y-2 text-xs leading-4 text-muted">
      <li className={item}>
        <span aria-hidden="true" className="relative block h-4 w-24 shrink-0">
          <span className="absolute inset-x-0 top-[7px] h-0.5 bg-rule" />
          <span className="absolute top-[3px] left-[18%] h-2.5 w-[58%] ring-[1.5px] ring-ink ring-inset" />
          <span className="marker-edge absolute top-px left-[44%] h-3.5 w-1.5 bg-marker" />
        </span>
        Projected season average in fluoro, 10–90% range of the simulated seasons boxed
      </li>
      <li>
        <span className="font-semibold text-ink">VORP</span> points a round above a replacement player at his best
        position, in a {params.leagueSize}-team league
      </li>
      {fallback === "rows" ? (
        <li className={item}>
          <FallbackMark />
          positions from his team line-ups: AFL Fantasy hasn&apos;t listed him
        </li>
      ) : null}
      {fallback === "season" ? <li>{`Positions for ${board.season} come from team line-ups`}</li> : null}
      {hasAf(board) ? null : <li>{afMissing(board)}, so there&apos;s no AF projection column</li>}
    </ul>
  );
}

const FALLBACK_TITLE = "Positions from his team line-ups: AFL Fantasy hasn't listed him";

function FallbackMark() {
  return (
    <span title={FALLBACK_TITLE} className="text-xs leading-4 font-semibold text-muted">
      <span aria-hidden="true">line</span>
      <span className="sr-only">{FALLBACK_TITLE}</span>
    </span>
  );
}

function PositionTags({ row }: { row: FantasyPlayerRow }) {
  return (
    <span className="flex gap-1">
      {positionTags(row).map((p) => (
        <span key={p} className="cond px-1 text-xs leading-4 tracking-wide ring-1 ring-ink ring-inset">{p}</span>
      ))}
    </span>
  );
}

// Every cell carries the row's hairline (separate borders, so the pinned column keeps its rule when it scrolls).
const ruled = "border-b border-rule";
const num = `${ruled} px-2 py-1 text-right text-sm whitespace-nowrap`;
const headBase = "pb-2 align-bottom text-xs font-semibold tracking-wide uppercase whitespace-nowrap";
// Phones: the whole range box and its scale fit beside the pinned name and average before any sideways scroll.
const RANGE_WIDTH = "w-[6.875rem] min-w-[6.875rem] sm:w-36 sm:min-w-36 lg:w-80 lg:min-w-80";
const RANGE_PAD = "px-2 sm:px-3";
// On phones the scrolled columns start past the screen's right edge, so the first screen ends cleanly on the range.
const PHONE_POS_PAD = "pr-2 pl-8 sm:pl-2";

function PlayerCell({ row, rank, params, marks, open }: {
  row: FantasyPlayerRow; rank: number; params: FantasyParams; marks: boolean; open: boolean;
}) {
  const club = clubFor(row.team);
  const short = shortName(row.name);
  return (
    <th scope="row"
        className={`${ruled} sticky left-0 z-[2] h-[2.125rem] bg-ground py-1 pr-2 pl-0 text-left font-normal
          sm:pr-3`}>
      <span className="flex w-[11rem] items-center gap-1.5 sm:w-[13rem] sm:gap-2 lg:w-auto lg:min-w-[15rem]">
        <span className="cond w-6 shrink-0 text-right text-lg leading-none text-muted sm:w-7">{rank}</span>
        <span
          aria-hidden="true"
          className="cond inline-flex h-5 w-9 shrink-0 items-center justify-center text-xs leading-none"
          style={{
            background: club.colour,
            color: readableTextOn(club.colour),
            boxShadow: `inset 0 0 0 1px ${isPale(club.colour) ? "var(--field-edge-pale)" : "var(--field-edge)"}`,
          }}
        >
          {club.code}
        </span>
        {/* One line: a long name shows as initial + surname ("J. Dawson"), never an ellipsis (whole in its title and to assistive tech). */}
        <span className="flex min-w-0 items-baseline gap-x-1.5">
            <Link
              // The open player's name closes his panel.
              href={fantasyHref(params, { player: open ? undefined : row.player_id })}
              scroll={false}
              data-player-link={row.player_id}
              aria-expanded={open}
              aria-controls={open ? panelId(row.player_id) : undefined}
              title={row.name}
              className="min-w-0 text-sm leading-[1.125rem] font-semibold break-words
                underline-offset-[0.2em] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2
                focus-visible:outline-focus"
            >
              {/* Phones show the short form when the whole name won't fit; never an ellipsis. */}
              {short === row.name ? row.name : (
                <>
                  <span aria-hidden="true" data-short-name=""
                        className={`sm:hidden ${short.length > PHONE_NAME_BUDGET ? "text-[0.8125rem]" : ""}`}>
                    {short}
                  </span>
                  <span aria-hidden="true" className="hidden sm:inline">{row.name}</span>
                  <span className="sr-only">{row.name}</span>
                </>
              )}
              <span className="sr-only"> ({club.name})</span>
            </Link>
            {marks && row.position_fallback ? <FallbackMark /> : null}
        </span>
      </span>
    </th>
  );
}

function AfCell({ row }: { row: FantasyPlayerRow }) {
  return (
    <td className={`${num} text-muted`}>
      <span className="inline-flex items-center gap-1.5">
        {row.af_status === "injured" ? (
          <span className="px-1 text-xs leading-4 font-semibold ring-1 ring-muted ring-inset">Injured</span>
        ) : null}
        {row.af_proj_avg === null ? DASH : row.af_proj_avg.toFixed(1)}
      </span>
    </td>
  );
}

function PlayerRow({ row, rank, index, scale, params, marks, open, af }: {
  row: FantasyPlayerRow; rank: number; index: number; scale: Scale; params: FantasyParams; marks: boolean;
  open: boolean; af: boolean;
}) {
  const totalRange = `10–90% range ${whole(row.season_total_p10)} to ${whole(row.season_total_p90)}`;
  return (
    // The open player's row: an 8% ink tint on every cell (the pinned one included), as This round's open row.
    <tr data-player={row.name} aria-current={open ? "true" : undefined}
        className={open ? "[&>*]:bg-[color-mix(in_srgb,var(--ink)_8%,var(--ground))]" : undefined}>
      <PlayerCell row={row} rank={rank} params={params} marks={marks} open={open} />
      <td className={`${ruled} hidden px-2 py-1 lg:table-cell`}><PositionTags row={row} /></td>
      <td className={`${num} pl-2 sm:pl-3`}>
        <span className="cond text-lg leading-none">
          {row.expected_season_avg === null ? DASH : row.expected_season_avg.toFixed(1)}
        </span>
      </td>
      <td className={`${ruled} ${RANGE_PAD} py-1 ${RANGE_WIDTH}`}>
        <FantasyRangeBar row={row} scale={scale} index={index} />
      </td>
      {/* Below lg the tags follow the range in the scrolled part, so each row holds one line. */}
      <td className={`${ruled} ${PHONE_POS_PAD} py-1 lg:hidden`}><PositionTags row={row} /></td>
      <td className={num}>{row.expected_games_remaining.toFixed(1)}</td>
      <td className={num} title={totalRange}>
        {whole(row.expected_season_total)}
        <span className="sr-only">, {totalRange}</span>
      </td>
      <td className={num}>{formatVorp(row.vorp)}</td>
      {af ? <AfCell row={row} /> : null}
      <td className={`${num} pr-0`}>{formatChance(row.chance_next)}</td>
    </tr>
  );
}

type Group = { label: string; rows: FantasyPlayerRow[]; start: number; soft: boolean };

/**
 * The sorted rows split into tiers where the sort metric drops away; players without a value come last. Each tier
 * after the first says the drop that earned its rule, or "no clear drop" when the size cap forced a soft cut.
 */
function groups(rows: FantasyPlayerRow[], sort: FantasySort): Group[] {
  const values = rows.map((r) => sortValue(r, sort)).filter((v): v is number => v !== null);
  const cuts = tierCuts(values, sort);
  const spans: { start: number; end: number }[] = [];
  let start = 0;
  for (const end of [...cuts.map((c) => c.index), values.length - 1]) {
    if (end < start) continue;
    spans.push({ start, end });
    start = end + 1;
  }
  // Whole numbers unless a neighbouring tier would print the same number at their shared boundary.
  const same = (a: number, b: number) => Math.round(a) === Math.round(b);
  const out: Group[] = spans.map(({ start: s, end: e }, i) => {
    const before = spans[i - 1];
    const after = spans[i + 1];
    const collide = sort !== "total" && ((before !== undefined && same(values[before.end], values[s]))
      || (after !== undefined && same(values[e], values[after.start])));
    const cut = cuts[i - 1];
    const range = tierLabel(i + 1, values[e], values[s], collide ? 1 : undefined);
    const tail = cut === undefined ? "" : cut.soft ? " · no clear drop" : ` · ${dropLabel(cut.drop, sort)}`;
    return { label: range + tail, rows: rows.slice(s, e + 1), start: s, soft: cut?.soft ?? false };
  });
  if (start < rows.length) {
    const missing = sort === "af" ? "AFL Fantasy projection" : SORT_NAMES[sort];
    out.push({ label: `No ${missing}`, rows: rows.slice(start), start, soft: false });
  }
  return out;
}

/** A tier's head: a heavy rule where the metric genuinely drops, a hairline where the size cap forced a soft cut. */
function TierRule({ label, columns, soft }: { label: string; columns: number; soft: boolean }) {
  return (
    <tr>
      <th scope="rowgroup" colSpan={columns} data-tier={soft ? "soft" : ""}
          className="relative h-6 p-0 text-left align-middle">
        <span aria-hidden="true" className={`absolute inset-x-0 top-1/2 -translate-y-1/2 ${
          soft ? "h-px bg-rule" : "h-[3px] bg-rule-strong"}`} />
        <span className={`cond sticky left-0 z-[1] inline-block bg-ground pr-3 text-[0.8125rem] leading-6
          tracking-[0.08em] [word-spacing:0.15em] ${soft ? "text-muted" : "text-ink"}`}>
          {label}
        </span>
      </th>
    </tr>
  );
}

const COLUMNS = 11;

/**
 * The rankings board: every listed player as one ruled row under the current sort and position, his projected season
 * average drawn on one board-wide scale, heavy rules where the sort metric drops away (tiers). The top 100 first, then
 * "Show all"; a position filter shows its whole pool. Phones pin the player column and scroll the rest sideways.
 */
export function FantasyBoardTable({ board, params, detail }: {
  board: FantasyBoard; params: FantasyParams;
  /** The open player's details (`params.player`), or why there are none. */
  detail?: PanelDetail;
}) {
  // With no AF projections at all the AF column goes, and AF sort keeps (and tiers, and marks) the model's average.
  const af = hasAf(board);
  const noAf = params.sort === "af" && !af;
  const sort: FantasySort = noAf ? "avg" : params.sort;
  const sorted = sortRows(board.players, sort);
  const marks = fallbackMode(board.players) === "rows";
  // An open player below the top 100 shows the whole board, so his row and panel are on show.
  const openBelowTop = sorted.findIndex((p) => p.player_id === params.player) >= BOARD_TOP;
  const all = params.all || openBelowTop;
  const capped = !all && params.position === "ALL" && sorted.length > BOARD_TOP;
  const shown = capped ? BOARD_TOP : sorted.length;
  // The scale fits the rows on show, so the bars use the width the visible spread needs.
  const scale = boardScale(sorted.slice(0, shown));
  const tiers = groups(sorted, sort);
  const preseason = board.round === -1;
  const asOf = preseason ? "before the season" : `after ${roundLabel(board.round)}`;
  // Remounts on any change of view, so the range bars draw in again.
  const key = [board.season, board.round, params.sort, params.position, params.leagueSize, params.def, params.mid,
    params.ruc, params.fwd, params.bench].join("-");

  const head = (column: FantasySort | null) =>
    `${ruled} ${headBase} px-2 text-right ${sort === column ? "text-ink" : "text-muted"}`;
  const ariaSort = (column: FantasySort) => (sort === column ? "descending" : undefined);
  const mid = (scale.min + scale.max) / 2;

  return (
    <div className="flex flex-col gap-3">
      {noAf ? (
        <p className="text-sm text-muted">{afMissing(board)}, so the board keeps the model&apos;s order.</p>
      ) : null}
      <div className="@container relative -mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        <table key={key} className="w-full border-separate border-spacing-0 text-sm">
          <caption className="sr-only">
            {board.season} AFL Fantasy projections {asOf}: {sorted.length} players ranked by{" "}
            {SORT_NAMES[sort]}, in tiers, with each player&apos;s projected season average and its 10–90% range,
            expected games, total, VORP,{af ? " AFL Fantasy\u2019s projected average" : ""} and chance of
            playing the next game.
          </caption>
          <thead>
            <tr>
              <th scope="col"
                  className={`${ruled} ${headBase} sticky left-0 z-[2] bg-ground pl-[5.25rem] text-left text-muted`}>
                Player
              </th>
              <th scope="col" className={`${head(null)} hidden text-left lg:table-cell`}>Pos</th>
              <th scope="col" aria-sort={ariaSort("avg")} className={`${head("avg")} pl-2 sm:pl-3`}>Avg</th>
              <th scope="col" className={`${ruled} ${headBase} ${RANGE_PAD} text-left text-muted ${RANGE_WIDTH}`}>
                <span className="block">10–90% range</span>
                <span aria-hidden="true" data-scale={`${scale.min}-${scale.max}`}
                      className="relative mt-1 block h-4 font-normal tracking-normal normal-case">
                  <span className="absolute left-0">{scale.min}</span>
                  <span className="absolute left-1/2 -translate-x-1/2">{mid}</span>
                  <span className="absolute right-0">{scale.max}</span>
                </span>
              </th>
              <th scope="col" className={`${head(null)} ${PHONE_POS_PAD} text-left lg:hidden`}>Pos</th>
              <th scope="col" className={head(null)} title={preseason ? "Expected games this season"
                : "Expected games left this season"}>
                {preseason ? "Games" : "Games left"}
              </th>
              <th scope="col" aria-sort={ariaSort("total")} className={head("total")}>Total</th>
              <th scope="col" aria-sort={ariaSort("vorp")} className={head("vorp")}>VORP</th>
              {af ? (
                <th scope="col" aria-sort={ariaSort("af")} className={head("af")}
                    title="AFL Fantasy's projected average">AF proj</th>
              ) : null}
              <th scope="col" className={`${head(null)} pr-0`}>Next game</th>
            </tr>
          </thead>
          {tiers.filter((g) => g.start < shown).map((g) => (
            <tbody key={g.label}>
              <TierRule label={g.label} columns={COLUMNS} soft={g.soft} />
              {g.rows.slice(0, shown - g.start).map((row, i) => {
                const open = row.player_id === params.player;
                return (
                  <Fragment key={row.player_id}>
                    <PlayerRow row={row} rank={g.start + i + 1} index={g.start + i} scale={scale} params={params}
                               marks={marks} open={open} af={af} />
                    {open ? (
                      <tr data-panel={row.player_id}>
                        {/* Pinned to the scroll box's width, so the panel stays in view when the board scrolls. */}
                        <td colSpan={COLUMNS} className="border-b border-rule p-0">
                          <div className="sticky left-0 w-[100cqw]">
                            <FantasyPlayerPanel row={row} detail={detail ?? "error"} params={params}
                                                season={board.season} round={board.round}
                                                source={board.source} />
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
      {capped ? (
        <p className="text-sm">
          <Link href={fantasyHref(params, { all: true, player: undefined })} scroll={false} className={linkClass}>
            Show all {sorted.length} players
          </Link>
        </p>
      ) : all && params.position === "ALL" && sorted.length > BOARD_TOP ? (
        <p className="text-sm">
          <Link href={fantasyHref(params, { all: false, player: undefined })} scroll={false} className={linkClass}>
            Show the top {BOARD_TOP}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
