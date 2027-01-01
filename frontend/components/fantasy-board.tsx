import Link from "@/components/link";
import { Fragment, type ReactNode } from "react";

import { ByeTag } from "@/components/bye-tag";
import { ClubChip } from "@/components/club-swatch";
import { FantasyPanelRow, FantasyPanels } from "@/components/fantasy-panel-slot";
import { FantasyPlayerPanel, type PanelDetail } from "@/components/fantasy-player-panel";
import { FantasyPlayerToggle } from "@/components/fantasy-player-toggle";
import { PIN_EDGE } from "@/components/pin-edge";
import { InjuryKeyItem, InjuryTag } from "@/components/fantasy-injury-tag";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { MarkIcon } from "@/components/list/mark-icon";
import type { Mark } from "@/lib/list/types";
import { FantasyRangeBar } from "@/components/fantasy-range-bar";
import { TopScrollbar } from "@/components/top-scrollbar";
import { FantasyPeriod } from "@/components/fantasy-settings";
import type { FantasyBoard, FantasyPlayerRow, FantasySeason, Source } from "@/lib/api";
import {
  boardGroups, type BoardGroup, boardScale, fantasyHref, formatChance, formatVorp, PHONE_NAME_BUDGET, positionTags, roundLabel,
  matchesSearch, mergeTaken, SORT_NAMES, shortName, sortRows, TIERED_SORTS, type FantasyParams, type FantasySort, type Scale,
} from "@/lib/fantasy";
import { byeLabel, type Byes } from "@/lib/byes";
import { team as clubFor } from "@/lib/teams";

/** Rows shown before "Show all" (a position filter always shows its whole pool). */
export const BOARD_TOP = 100;

export const linkClass = "font-semibold text-ink underline";
const whole = (n: number) => Math.round(n).toLocaleString("en-AU");

const DASH = "—";

/** How positions are marked: per row when the board mixes AFL Fantasy's and ours, once for the season when every
 * position is ours (a season with no AFL Fantasy positions article), not at all when none is. */
export function fallbackMode(players: FantasyPlayerRow[]): "none" | "rows" | "season" {
  const ours = players.filter((p) => p.position_fallback).length;
  return ours === 0 ? "none" : ours === players.length ? "season" : "rows";
}

/** How to use the Season board, under the title. */
export const RANKINGS_HOW_TO = "Every listed player ranked by his projected season average. Sort by any column, filter "
  + "by position, search by name, and set your league's teams and starting spots to rank by value over replacement "
  + "(VORP). Open a player with the arrow for his next game, the rest of his season and how his projection has moved.";

/** How to use This round's player list, under the title. */
export const ROUND_HOW_TO = "Every player in the round ranked by his expected AFL Fantasy score, with its 10–90% "
  + "Outcome Range. Pick a round above, filter by position or search by name, or show the round by game; open a "
  + "player with the arrow for the working behind his score.";

/** How to use This round game by game, under the title. */
export const ROUND_GAMES_HOW_TO = "Each game's players with their expected AFL Fantasy score for the round and its "
  + "10–90% Outcome Range. Pick a round above, or show every player in one list; open a player with the arrow for the "
  + "working behind his score.";

/**
 * Title, status chip and how to use the page, with the season and round selects at the right. The chip says where the
 * projection stands as the ladder's does ("Pre-season", "After Round 5"); a past season's says "Backtest" (its round
 * is in the After round select beside it).
 */
export function FantasyHeader({ season, round, source, seasons, params, subline, period }: {
  season: number; round: number; source: Source; seasons: FantasySeason[]; params: FantasyParams;
  /** This round view's own how-to and selects (the board's: the Rankings how-to and "After round"). */
  subline?: string; period?: ReactNode;
}) {
  const backtest = source === "backtest";
  const status = backtest ? "Backtest" : round === -1 ? "Pre-season" : `After ${roundLabel(round)}`;
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
      <div className="flex min-w-0 grow basis-full flex-col gap-2 lg:basis-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Fantasy rankings · {season}</h1>
          <span className={`cond px-1.5 py-0.5 text-xs tracking-wider ${
            backtest ? "bg-ink text-ground" : "ring-[1.5px] ring-ink ring-inset"
          }`}>
            {status}
          </span>
        </div>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          {subline ?? RANKINGS_HOW_TO}{" "}
          <Link href="/about/fantasy" className={`${linkClass} whitespace-nowrap`}>How the projections work</Link>
        </p>
      </div>
      {period ?? <FantasyPeriod params={params} seasons={seasons} season={season} round={round} />}
    </div>
  );
}

/** What the board's marks mean, in their own marks; above the board, as the Brownlow sheet's key. */
export function FantasyKey({ board }: { board: FantasyBoard }) {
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
        Season average in fluoro, 10–90% Outcome Range boxed
      </li>
      {fallback === "rows" ? (
        <li className={item}>
          <FallbackMark />
          Positions from team line-ups, not AFL Fantasy
        </li>
      ) : null}
      {fallback === "season" ? <li>{`${board.season} positions from team line-ups`}</li> : null}
      {board.players.some((p) => p.injury) ? <li><InjuryKeyItem /></li> : null}
      {board.players.some((p) => p.p_avg_100 != null) ? (
        <li>
          A projected average is the middle of a player&apos;s range, so more players usually average 100 than are projected
          to: 100+ % is each player&apos;s chance.{" "}
          <Link href="/about/fantasy#hundred" className={`${linkClass} whitespace-nowrap`}>How to read it</Link>
        </li>
      ) : null}
    </ul>
  );
}

const FALLBACK_TITLE = "Positions from his team line-ups: AFL Fantasy hasn't listed him";

function FallbackMark() {
  return (
    <span title={FALLBACK_TITLE} className="text-xs leading-4 font-semibold text-muted">
      <span aria-hidden="true">Lineup</span>
      <span className="sr-only">{FALLBACK_TITLE}</span>
    </span>
  );
}

/** His position chips, then the "Lineup" mark when they came from team line-ups (and the board marks rows), and his
 * club's bye when the board shows byes. */
function PositionTags({ row, marks, bye }: { row: FantasyPlayerRow; marks: boolean; bye: string | null }) {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <FantasyPositionTags positions={positionTags(row)} />
      {marks && row.position_fallback ? <FallbackMark /> : null}
      <ByeTag label={bye} />
    </span>
  );
}

// Every cell carries the row's hairline (separate borders, so the pinned column keeps its rule when it scrolls).
export const ruled = "border-b border-rule";
export const num = `${ruled} px-2 py-1 text-right text-sm whitespace-nowrap`;
export const headBase = "pb-2 align-bottom text-xs font-semibold tracking-wide uppercase whitespace-nowrap";
// Phones: the range box scrolls in after the pinned name, the positions and the average.
const RANGE_WIDTH = "w-[6.875rem] min-w-[6.875rem] sm:w-36 sm:min-w-36 lg:w-64 lg:min-w-64";
// Draft mode: narrower from 1024px (the row's buttons take the width), wider again beside My team from 1440px.
const DRAFT_RANGE_WIDTH = "w-[6.875rem] min-w-[6.875rem] sm:w-36 sm:min-w-36 lg:w-44 lg:min-w-44 "
  + "min-[90rem]:w-48 min-[90rem]:min-w-48";
const RANGE_PAD = "px-2 sm:px-3";

/** Draft mode's marks on the board (components/draft/draft-board.tsx). */
export type BoardDraft = {
  /** Rows shown struck through and unranked (the board's rows include them only when Show taken is on). */
  taken: ReadonlySet<string>;
  /** "Best DEF" and the like, per player. */
  tags: ReadonlyMap<string, string[]>;
  /** The user's hot and cold marks, when the board is their own list. */
  marks?: ReadonlyMap<string, Mark>;
  /** The Taken / Draft buttons, at the start of the pinned cell. */
  actions: (row: FantasyPlayerRow) => ReactNode;
};

/** What a "Best DEF"-style tag means (its title and screen-reader text): the draft's own arithmetic, not the model. */
export const BEST_TAG_TITLE = "Best available for an open slot in My team: highest VORP for that slot (FLEX: any position), or under My list the "
  + "first in your list who fits, from the rankings in use";

/** A draft row's "Best DEF" tags: ink outlines, never fluoro (the pick is the draft's arithmetic, not a model call). */
function BestTags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    // Below 1024px: under the name at the line's right, stacked; from 1024px: after the name, side by side.
    <span className="col-[3/5] row-start-2 flex flex-col items-end gap-0.5 justify-self-end lg:flex-row lg:items-center
      lg:gap-1">
      {tags.map((t) => (
        <span key={t} data-tag="" title={BEST_TAG_TITLE}
              className="cond px-1 text-xs leading-4 tracking-wider whitespace-nowrap ring-[1.5px] ring-ink ring-inset">
          {t}<span className="sr-only"> available for an open slot</span>
        </span>
      ))}
    </span>
  );
}

function PlayerCell({ row, rank, taken, tags, mark, actions, params, open }: {
  row: FantasyPlayerRow; rank: number | null; taken: boolean; tags: string[]; mark?: Mark; actions?: ReactNode;
  params: FantasyParams; open: boolean;
}) {
  const club = clubFor(row.team);
  const short = shortName(row.name);
  const draft = actions !== undefined;
  // Draft rows below 1024px are two lines: rank, chip, name and toggle, then the row's compact buttons with any
  // Best tags at the right; on phones the pinned cell stays narrow enough that the average and the whole range are on
  // the first screen. From 1024px everything sits on one line, buttons first, the name never wrapping.
  const layout = draft
    ? "grid w-[12.5rem] grid-cols-[1.5rem_2.25rem_minmax(0,1fr)_1.5rem] items-center gap-x-1.5 gap-y-1 "
      + "sm:w-[15rem] sm:gap-x-2 lg:flex lg:w-auto lg:min-w-[15rem] lg:gap-2"
    : "flex w-[11rem] items-center gap-1.5 sm:w-[13rem] sm:gap-2 lg:w-auto lg:min-w-[15rem]";
  return (
    <th scope="row"
        className={`${ruled} sticky left-0 z-[2] h-[2.125rem] bg-ground py-1 pr-2 pl-0 text-left font-normal
          sm:pr-3 ${PIN_EDGE}`}>
      <span className={layout}>
        {/* The buttons start under the club chip (the rank column stays clear), sized to the name line. */}
        {draft ? <span className="col-[2/4] row-start-2 flex lg:contents">{actions}</span> : null}
        <span className="cond w-6 shrink-0 text-right text-lg leading-none text-muted sm:w-7">{rank ?? ""}</span>
        <ClubChip club={club} dim={taken} />
        {/* One line: a long name shows as initial + surname ("J. Dawson"), never an ellipsis (whole in its title and to assistive tech). */}
        <span className="flex min-w-0 grow items-baseline gap-x-1.5">
          <span title={row.name} className={`min-w-0 text-sm leading-[1.125rem] font-semibold break-words ${
            draft ? "lg:whitespace-nowrap" : ""} ${
            taken ? "text-muted line-through decoration-[1.5px]" : ""}`}>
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
            {taken ? <span className="sr-only">, taken</span> : null}
            {row.injury ? <InjuryTag note={row.injury} /> : null}
          </span>
          {mark ? <span className="self-center"><MarkIcon mark={mark} /></span> : null}
        </span>
        <BestTags tags={tags} />
        {/* The details toggle, at the pinned cell's right so it stays on screen when phones scroll the board. */}
        <FantasyPlayerToggle playerId={row.player_id} name={row.name} params={params} open={open}
                             className="-mr-2 sm:mr-0" />
      </span>
    </th>
  );
}

/** Last season's home-and-away average (any club), with his games in its title; a dash with no games. */
function LastSeasonCell({ row, season }: { row: FantasyPlayerRow; season: number }) {
  const avg = row.last_season_avg ?? null;
  const games = row.last_season_games ?? 0;
  if (avg === null) return <td className={`${num} text-muted`}>{DASH}</td>;
  const note = `${avg.toFixed(1)} average from ${games} ${games === 1 ? "game" : "games"} in ${season - 1}`;
  return (
    <td className={num} title={note}>
      {avg.toFixed(1)}
      <span className="sr-only">, {games} {games === 1 ? "game" : "games"}</span>
    </td>
  );
}

function PlayerRow({ row, rank, taken, tags, mark, actions, index, scale, params, marks, bye, open, rangeWidth, season, hundred }: {
  row: FantasyPlayerRow; rank: number | null; taken: boolean; tags: string[]; mark?: Mark; actions?: ReactNode; index: number; scale: Scale; params: FantasyParams; marks: boolean; bye: string | null;
  open: boolean; rangeWidth: string; season: number; hundred: boolean;
}) {
  const totalRange = row.season_total_p10 === row.season_total_p90
    ? undefined
    : `10–90% outcome range ${whole(row.season_total_p10)} to ${whole(row.season_total_p90)}`;
  return (
    // The open player's row: an 8% ink tint on every cell (the pinned one included), as This round's open row.
    <tr data-player={row.name} aria-current={open ? "true" : undefined} data-status={taken ? "taken" : undefined}
        className={[open ? "[&>*]:bg-[color-mix(in_srgb,var(--ink)_8%,var(--ground))]" : "",
          // A taken row is out of play: graphite figures, its range and club chip at half strength.
          taken ? "[&>td]:text-muted" : "",
          // Two-line draft rows (below 1024px): the figures sit level with the name, not between the lines.
          actions ? "max-lg:[&>td]:pt-2.5 max-lg:[&>td]:align-top" : ""].join(" ").trim() || undefined}>
      <PlayerCell row={row} rank={rank} taken={taken} tags={tags} mark={mark} actions={actions} params={params} open={open} />
      <td className={`${ruled} px-2 py-1`}><PositionTags row={row} marks={marks} bye={bye} /></td>
      <td className={`${num} pl-2 sm:pl-3`}>
        <span className="cond text-lg leading-none">
          {row.expected_season_avg === null ? DASH : row.expected_season_avg.toFixed(1)}
        </span>
      </td>
      <td className={`${ruled} ${RANGE_PAD} py-1 ${rangeWidth}`}>
        <div className={taken ? "opacity-50" : undefined}>
          <FantasyRangeBar row={row} scale={scale} index={index} />
        </div>
      </td>
      <LastSeasonCell row={row} season={season} />
      {hundred ? <td className={num}>{formatChance(row.p_avg_100 ?? null)}</td> : null}
      <td className={num}>{row.expected_games_remaining.toFixed(1)}</td>
      <td className={num} title={totalRange}>
        {whole(row.expected_season_total)}
        {totalRange ? <span className="sr-only">, {totalRange}</span> : null}
      </td>
      <td className={num}>{formatVorp(row.vorp)}</td>
      <td className={`${num} pr-0`}>{formatChance(row.chance_next)}</td>
    </tr>
  );
}

/** A tier's head: its name on a heavy rule. */
function TierRule({ label, columns }: { label: string; columns: number }) {
  return (
    <tr>
      <th scope="rowgroup" colSpan={columns} data-tier="" className="relative h-6 p-0 text-left align-middle">
        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 bg-rule-strong" />
        <span className={`cond sticky left-0 z-[1] inline-block bg-ground pr-3 text-[0.8125rem] leading-6
          tracking-[0.08em] [word-spacing:0.15em] text-ink ${PIN_EDGE}`}>
          {label}
        </span>
      </th>
    </tr>
  );
}

/** Without the 100+ % column, which shows once the projection carries chances. */
const BASE_COLUMNS = 10;

/**
 * A column head that sorts the board by its column, highest first (as the Sort select; the board has no ascending
 * order). The active column's head is ink with a small ▼. Keeps the other settings and the open player.
 */
function SortLink({ column, active, params, children }: {
  column: FantasySort; active: boolean; params: FantasyParams; children: ReactNode;
}) {
  return (
    <Link
      href={fantasyHref(params, { sort: column })}
      scroll={false}
      aria-label={`Sort by ${SORT_NAMES[column]}${active ? ", highest first" : ""}`}
      className="inline-flex items-end justify-end gap-0.5 transition-colors duration-150 hover:text-ink
        focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <span>{children}</span>
      {active ? <span aria-hidden="true" className="pb-px text-[0.625rem]">▼</span> : null}
    </Link>
  );
}

/**
 * The rankings board: every listed player as one ruled row under the current sort and position, his projected season
 * average drawn on one board-wide scale, heavy rules where the sort metric drops away (tiers). The top 100 first, then
 * "Show all"; a position filter shows its whole pool. Phones pin the player column and scroll the rest sideways.
 */
export function FantasyBoardTable({ board, params, detail, rows, draft, groups, byes = {} }: {
  board: FantasyBoard; params: FantasyParams;
  /** A fixed order with its own tiers (e.g. My list); the sort heads become plain text. */
  groups?: BoardGroup[];
  /** Each club's byes to come, to show beside its players; empty when they are off. */
  byes?: Byes;
  /** Rows to show instead of `board.players` (already filtered by position). */
  rows?: FantasyPlayerRow[];
  /** Draft mode's marks: taken rows in place, tags and row buttons. */
  draft?: BoardDraft;
  /** The open player's details (`params.player`), or why there are none. */
  detail?: PanelDetail;
}) {
  const sort: FantasySort = params.sort;
  const source = rows ?? board.players;
  const takenIds = draft?.taken ?? new Set<string>();
  const inPlay = source.filter((r) => !takenIds.has(r.player_id));
  const available = groups ? inPlay : sortRows(inPlay, sort);
  const takenRows = source.filter((r) => takenIds.has(r.player_id));
  const tiers = groups ?? mergeTaken(boardGroups(available, sort), takenRows, sort);
  const sorted = tiers.flatMap((g) => g.rows); // the rows in board order, taken ones in place
  const listed = groups ? groups.flatMap((g) => g.rows).filter((r) => !takenIds.has(r.player_id)) : available;
  const rankOf = new Map(listed.map((r, i) => [r.player_id, i + 1]));
  const marks = fallbackMode(board.players) === "rows";
  // An open player below the top 100 shows the whole board, so his row and panel are on show.
  const openBelowTop = sorted.findIndex((p) => p.player_id === params.player) >= BOARD_TOP;
  const all = params.all || openBelowTop;
  // A search shows every match on the whole board, each at his overall rank and in his tier.
  const search = params.q;
  const visible = (row: FantasyPlayerRow) => !search || matchesSearch(row.name, search);
  const matched = search ? sorted.filter(visible).length : sorted.length;
  const capped = !search && !all && params.position === "ALL" && sorted.length > BOARD_TOP;
  const shown = capped ? BOARD_TOP : sorted.length;
  // The scale fits the rows on show, so the bars use the width the visible spread needs.
  const scale = boardScale(sorted.slice(0, shown).filter(visible));
  const preseason = board.round === -1;
  const hundred = board.players.some((p) => p.p_avg_100 != null);
  const columns = BASE_COLUMNS + (hundred ? 1 : 0);
  const asOf = preseason ? "before the season" : `after ${roundLabel(board.round)}`;
  // Remounts on any change of view, so the range bars draw in again.
  const key = [board.season, board.round, params.sort, params.position, params.leagueSize, params.def, params.mid,
    params.ruc, params.fwd, params.flex, params.bench].join("-");

  // Number columns: right-aligned with 8px padding, as their cells.
  const head = (column: FantasySort | null) =>
    `${ruled} ${headBase} px-2 text-right ${!groups && sort === column ? "text-ink" : "text-muted"}`;
  // The Pos columns: left-aligned with their cells' own padding, so the head sits over the first tag.
  const posHead = `${ruled} ${headBase} text-left text-muted`;
  const ariaSort = (column: FantasySort) => (!groups && sort === column ? "descending" : undefined);
  const sortLink = (column: FantasySort, label: string) => (groups ? label : (
    <SortLink column={column} active={sort === column} params={params}>{label}</SortLink>
  ));
  // Draft mode sorts only by avg, total, vorp or last season, so its Games and Next game heads are plain text.
  const unsortable = (column: FantasySort, label: string) => (params.draft ? label : sortLink(column, label));
  const mid = (scale.min + scale.max) / 2;
  const rangeWidth = draft ? DRAFT_RANGE_WIDTH : RANGE_WIDTH;

  return (
    <div className="flex flex-col gap-3">
      <FantasyPanels player={params.player}>
      {/* Its sideways scrollbar is also at the top (TopScrollbar), as the Brownlow sheet's. */}
      <TopScrollbar edge="-mx-4 sm:mx-0" className="@container relative -mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        <table key={key} className="w-full border-separate border-spacing-0 text-sm">
          <caption className="sr-only">
            {board.season} AFL Fantasy projections {asOf}: {sorted.length} players ranked by{" "}
            {groups ? "your pre-draft list, in your tiers" : `${SORT_NAMES[sort]}${TIERED_SORTS.includes(sort) ? ", in tiers" : ""}`}, with each player&apos;s projected season average and its 10–90% outcome range,
            his {board.season - 1} average,{hundred ? " chance of averaging 100 or more," : ""} expected games, total, VORP and chance of playing the next game.
          </caption>
          <thead>
            <tr>
              <th scope="col"
                  className={`${ruled} ${headBase} sticky left-0 z-[2] bg-ground text-left text-muted ${PIN_EDGE} ${
                    draft ? "pl-0" : "pl-[5.25rem]"}`}>
                Player
              </th>
              <th scope="col" className={`${posHead} px-2`}>Pos</th>
              <th scope="col" aria-sort={ariaSort("avg")} className={`${head("avg")} pl-2 sm:pl-3`}>
                {sortLink("avg", "Proj avg")}
              </th>
              <th scope="col" className={`${ruled} ${headBase} ${RANGE_PAD} text-left text-muted ${rangeWidth}`}>
                <span className="block whitespace-normal">10–90% Outcome Range</span>
                <span aria-hidden="true" data-scale={`${scale.min}-${scale.max}`}
                      className="relative mt-1 block h-4 font-normal tracking-normal normal-case">
                  <span className="absolute left-0">{scale.min}</span>
                  <span className="absolute left-1/2 -translate-x-1/2">{mid}</span>
                  <span className="absolute right-0">{scale.max}</span>
                </span>
              </th>
              <th scope="col" aria-sort={ariaSort("last")} className={head("last")}
                  title={`Home-and-away average in ${board.season - 1}, at any club`}>
                {sortLink("last", `${board.season - 1} avg`)}
              </th>
              {hundred ? (
                <th scope="col" aria-sort={ariaSort("hundred")} className={head("hundred")}
                    aria-label={params.draft || groups ? "Chance of averaging 100+" : undefined}
                    title="Chance of averaging 100 or more this season, if he plays at least 10 games">
                  {unsortable("hundred", "100+ %")}
                </th>
              ) : null}
              <th scope="col" aria-sort={ariaSort("games")} className={head("games")}
                  title={preseason ? "Expected games this season" : "Expected games left this season"}>
                {unsortable("games", preseason ? "Games" : "Games left")}
              </th>
              <th scope="col" aria-sort={ariaSort("total")} className={head("total")}>{sortLink("total", "Total")}</th>
              <th scope="col" aria-sort={ariaSort("vorp")} className={head("vorp")}>{sortLink("vorp", "VORP")}</th>
              <th scope="col" aria-sort={ariaSort("next")} className={`${head("next")} pr-0`}>
                {unsortable("next", "Next game")}
              </th>
            </tr>
          </thead>
          {tiers.filter((g) => g.start < shown && g.rows.some(visible)).map((g) => (
            <tbody key={g.label}>
              {g.label ? <TierRule label={g.label} columns={columns} /> : null}
              {g.rows.slice(0, shown - g.start).map((row, i) => {
                if (!visible(row)) return null;
                const open = row.player_id === params.player;
                return (
                  <Fragment key={row.player_id}>
                    <PlayerRow row={row} rank={rankOf.get(row.player_id) ?? null}
                               taken={takenIds.has(row.player_id)} tags={draft?.tags.get(row.player_id) ?? []}
                               mark={draft?.marks?.get(row.player_id)} actions={draft?.actions(row)} index={g.start + i} scale={scale} params={params}
                               marks={marks} bye={byeLabel(byes[row.team])} open={open} rangeWidth={rangeWidth} season={board.season}
                               hundred={hundred} />
                    {/* Renders only while he is open, opening (a placeholder until his details arrive) or closing. */}
                    <FantasyPanelRow playerId={row.player_id} name={row.name} columns={columns}
                                     shape={{ season: board.season, round: board.round, backtest: board.source === "backtest",
                                       gamesSoFar: row.games_so_far,
                                       gamesLeft: row.expected_games_remaining, roundsLeft: board.remaining_rounds }}>
                      {open ? (
                        <FantasyPlayerPanel row={row} detail={detail ?? "error"} params={params}
                                            season={board.season} round={board.round} source={board.source} />
                      ) : null}
                    </FantasyPanelRow>
                  </Fragment>
                );
              })}
            </tbody>
          ))}
        </table>
      </TopScrollbar>
      </FantasyPanels>
      {search ? (
        <p role="status" className="text-sm text-muted">
          {matched === 0 ? `No players match “${search}”` : `${matched} ${matched === 1 ? "player matches" : "players match"} “${search}”`}
          {" · "}
          <Link href={fantasyHref(params, { q: undefined })} scroll={false} className={linkClass}>Clear search</Link>
        </p>
      ) : capped ? (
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
