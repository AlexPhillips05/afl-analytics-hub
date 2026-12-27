import Link from "@/components/link";
import type { CSSProperties } from "react";

import { MedalIcon } from "@/components/icons";
import { PIN_EDGE } from "@/components/pin-edge";
import { RoundButton } from "@/components/brownlow-round-picker";
import { RangeBar } from "@/components/range-bar";
import { SheetLinks } from "@/components/sheet-links";
import { TopScrollbar } from "@/components/top-scrollbar";
import type { BrownlowSheet, SheetCell, SheetPlayer } from "@/lib/api";
import {
  formatChance, formatMiss, nextSheetSort, rangeScale, roundMark, roundName, SHEET_PAGE, sheetHref, sortPlayers, voteStep,
  type SheetSort, type SheetSortKey,
} from "@/lib/brownlow";
import { isPale, readableTextOn } from "@/lib/color";
import { team as clubFor } from "@/lib/teams";

const one = (v: number) => v.toFixed(1);
// The actual medal winner's row: a light ink tint (opaque, so the pinned name cell matches). Ink, not fluoro: the
// medal is a result, not the model's call.
export const WINNER_ROW = "bg-[color-mix(in_srgb,var(--ink)_8%,var(--ground))]";

// Every cell carries the row's hairline (separate borders, so the pinned column keeps its rule when it scrolls).
const ruled = "border-b border-rule";
// The heavy AFTER rule: 3px of ink down the right edge of the chosen round's column, header included.
const afterRule =
  "after:pointer-events-none after:absolute after:top-0 after:-right-[1.5px] after:-bottom-px after:z-[1] " +
  "after:w-[3px] after:bg-rule-strong";

// Fluoro by expected votes: solid with the ink edge from 2.5 (and the number), then lighter washes.
// Every vote box carries its number. Light mode outlines the lighter steps in ink so a faint wash still reads as a box
// (--marker-edge-bar: ink in light mode, none on the charcoal ground). The solid step takes the same light-only edge:
// on charcoal a dark inset edge made the 2.5+ boxes look smaller than the washes beside them.
const EDGE_LIGHT = "shadow-[inset_0_0_0_1px_var(--marker-edge-bar)]";
const FILL: Record<1 | 2 | 3 | 4, string> = {
  4: `${EDGE_LIGHT} bg-marker text-marker-ink`,
  3: `${EDGE_LIGHT} bg-marker/65 text-marker-ink`,
  2: `${EDGE_LIGHT} bg-marker/35 text-ink`,
  1: `${EDGE_LIGHT} bg-marker/15 text-ink`,
};
// Projected cells: the same steps a shade lighter, under a hatch (never solid, so they stay behind the played cells).
const WASH: Record<1 | 2 | 3 | 4, string> = { 1: "12%", 2: "28%", 3: "50%", 4: "65%" };
export const washColour = (step: 1 | 2 | 3 | 4) => `color-mix(in srgb, var(--marker) ${WASH[step]}, transparent)`;

/** What a cell says to a screen reader: "Round 12: 2.9 expected votes, 3 actual". */
function cellText(cell: SheetCell, counted: boolean): string {
  const name = roundName(cell.round);
  const votes = one(cell.expected_votes ?? 0);
  switch (cell.status) {
    case "played":
      return `${name}: ${votes} expected votes${counted ? `, ${cell.actual_votes ?? 0} actual` : ""}`;
    case "projected":
      return `${name}: projected, ${votes} expected votes`;
    case "dnp":
      return `${name}: did not play`;
    case "awaiting":
      return `${name}: played, estimate to come`;
    case "bye":
      return `${name}: bye`;
  }
}

function Pips({ count }: { count: number }) {
  return (
    <span className="flex h-1 gap-0.5" aria-hidden="true">
      {Array.from({ length: Math.min(count, 3) }, (_, i) => (
        <span key={i} data-pip="" className="size-1 bg-ink" />
      ))}
    </span>
  );
}

/**
 * One round of a player's season. There are hundreds on screen, so each is as light as it can be: only the AFTER
 * column's cells are positioned, and what a cell says is its link's title or its mark's label, not a visually hidden
 * span (absolutely positioned and clipped: with 1,250 of them phones couldn't keep up with a sideways scroll).
 * The shared sizes are the `vote-*` utilities in globals.css, which keeps the page's HTML small.
 */
function RoundCell({ cell, player, col, row, after, season, asOf, counted, sort, limit, first = false }: {
  cell: SheetCell; player: string; col: number; row: number; after: boolean; season: number; asOf: number; counted: boolean;
  sort?: SheetSort; limit?: number; first?: boolean;
}) {
  const text = cellText(cell, counted);
  const step = cell.expected_votes === null ? 0 : voteStep(cell.expected_votes);
  const base = `vote-cell ${after ? `relative ${afterRule}` : ""}`;
  const data = { "data-round": cell.round, "data-status": cell.status, "data-after": after ? "true" : undefined };

  if (cell.status === "played") {
    const fill = step === 0 ? "" : `vote-fill ${FILL[step]}`;
    return (
      <td {...data} data-step={step} className={base}>
        <a
          data-sheet-link=""
          href={sheetHref({
            season, round: asOf, games: cell.round, player, fixtureId: cell.fixture_id ?? undefined, sort, limit,
          })}
          title={text}
          className="group vote-link"
        >
          <span
            className={`cond vote-box ${fill}`}
            style={{ "--col": col, "--row": row } as CSSProperties}
            aria-hidden="true"
          >
            {step >= 1 ? one(cell.expected_votes!) : null}
          </span>
          {counted ? <Pips count={cell.actual_votes ?? 0} /> : null}
        </a>
      </td>
    );
  }

  let mark = null;
  if (cell.status === "dnp") mark = <span className="size-2 ring-[1.5px] ring-muted ring-inset" />;
  else if (cell.status === "bye") mark = <span className="text-xs leading-none text-muted">B</span>;
  else if (cell.status === "awaiting") mark = <span className="h-6 w-[22px] border-[1.5px] border-dotted border-ink" />;
  const projected = cell.status === "projected";
  if (projected && step > 0) {
    // The wash block sits where a played cell's fill sits; the first one prints the per-game rate.
    mark = (
      <span
        data-wash=""
        className={`flex h-6 w-[22px] items-center justify-center text-xs leading-none font-semibold
          tabular-nums ${EDGE_LIGHT} ${first ? "" : "hatch-wash"} ${step >= 3 ? "text-marker-ink" : "text-ink"}`}
        style={{ backgroundColor: washColour(step as 1 | 2 | 3 | 4) }}
      >
        {first ? one(cell.expected_votes!) : null}
      </span>
    );
  }
  return (
    <td {...data} data-step={projected ? step : undefined} data-rate={projected && first ? "" : undefined}
        className={`${base} ${projected ? "hatch" : ""}`}>
      <span role="img" aria-label={text} title={text} className="flex h-11 flex-col items-center justify-center">
        {mark}
        {counted ? <span className="mt-1 h-1" /> : null}
      </span>
    </td>
  );
}

/** Summary columns, rendered in two places: after the name below lg, at the end of the row from lg. Only one copy is
 * ever displayed (the other is display:none), so assistive tech meets each value once. After the name, the leader's
 * chances come first (expected total, win, top 3, then the range bar) so a phone shows them without scrolling. */
type Place = "start" | "end";
const placeClass = (place: Place) => (place === "start" ? "lg:hidden" : "hidden lg:table-cell");

const headBase = "pb-2 align-bottom text-xs font-semibold tracking-wide text-muted uppercase whitespace-nowrap";

type Column = "so-far" | "expected" | "expected-range" | "win" | "top3" | "range" | "actual" | "diff";
const ORDER: Record<Place, Column[]> = {
  start: ["expected", "win", "top3", "range", "so-far", "actual", "diff"],
  end: ["so-far", "expected-range", "win", "top3", "actual", "diff"],
};
// Actual votes and the miss (actual minus expected) exist only once the season is counted.
const columns = (place: Place, counted: boolean) =>
  ORDER[place].filter((c) => counted || (c !== "actual" && c !== "diff"));
const padFor = (place: Place, c: Column, i: number, last: boolean) =>
  i === 0 ? (place === "end" ? "pl-4 pr-1.5" : "pl-3 pr-1.5") : last ? "pr-2 pl-1.5" : "px-1.5";

const SORT_LABEL: Record<SheetSortKey, string> = {
  "so-far": "votes so far", expected: "expected", win: "win", top3: "top 3", actual: "actual", diff: "diff",
};

/** A heading that sorts the sheet by its column, as the ratings list does: largest first, then smallest first. The
 * sort lives in the URL, so this is a link to the same sheet with the next sort. */
function SortLink({ column, align, ctx, children }: {
  column: SheetSortKey; align: "left" | "right"; ctx: HeadContext; children: React.ReactNode;
}) {
  const { sort } = ctx;
  const active = sort?.key === column;
  const order = sort?.dir === "desc" ? "largest first" : "smallest first";
  return (
    <Link
      href={sheetHref({
        season: ctx.season, round: ctx.asOf, games: ctx.games, player: ctx.player, sort: nextSheetSort(sort, column),
        limit: ctx.limit,
      })}
      scroll={false}
      aria-label={`Sort by ${SORT_LABEL[column]}${active ? `, ${order}` : ""}`}
      className={`inline-flex items-end gap-0.5 transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
        align === "right" ? "justify-end" : "justify-start"
      } ${active ? "text-ink" : ""}`}
    >
      <span>{children}</span>
      {active ? (
        <span aria-hidden="true" className="pb-px text-[0.625rem]">{sort?.dir === "desc" ? "▼" : "▲"}</span>
      ) : null}
    </Link>
  );
}

type HeadContext = { season: number; asOf: number; games?: number; player?: string; sort?: SheetSort; limit?: number };

function SummaryHeads({ place, counted, ctx }: { place: Place; counted: boolean; ctx: HeadContext }) {
  const p = placeClass(place);
  const cols = columns(place, counted);
  const th = (c: Column, i: number) => {
    const pad = padFor(place, c, i, i === cols.length - 1);
    const cls = `${ruled} ${p} ${headBase} ${pad}`;
    const key: SheetSortKey | null = c === "expected-range" ? "expected" : c === "range" ? null : c;
    const aria = key !== null && ctx.sort?.key === key
      ? (ctx.sort.dir === "desc" ? "descending" : "ascending") : undefined;
    switch (c) {
      case "so-far":
        return (
          <th key={c} scope="col" aria-sort={aria} className={`${cls} text-right`}>
            <SortLink column="so-far" align="right" ctx={ctx}>Votes{" "}<br />so far</SortLink>
          </th>
        );
      case "expected":
        return (
          <th key={c} scope="col" aria-sort={aria} className={`${cls} text-right`}>
            <SortLink column="expected" align="right" ctx={ctx}>Expected</SortLink>
          </th>
        );
      case "expected-range":
        return (
          <th key={c} scope="col" aria-sort={aria} className={`${cls} text-left`}>
            <SortLink column="expected" align="left" ctx={ctx}>Expected</SortLink>
            <span aria-hidden="true" className="block font-normal tracking-normal normal-case">10–90% Outcome Range</span>
          </th>
        );
      case "range":
        return (
          <th key={c} scope="col" className={`${cls} text-left font-normal tracking-normal normal-case`}>
            10–90% Outcome Range
          </th>
        );
      case "win":
        return (
          <th key={c} scope="col" aria-sort={aria} className={`${cls} text-left`}>
            <SortLink column="win" align="left" ctx={ctx}>Win</SortLink>
          </th>
        );
      case "top3":
        return (
          <th key={c} scope="col" aria-sort={aria} className={`${cls} text-right`}>
            <SortLink column="top3" align="right" ctx={ctx}>Top 3</SortLink>
          </th>
        );
      case "actual":
        return (
          <th key={c} scope="col" aria-sort={aria} className={`${cls} text-right`}>
            <SortLink column="actual" align="right" ctx={ctx}>Actual</SortLink>
          </th>
        );
      case "diff":
        return (
          <th key={c} scope="col" aria-sort={aria} className={`${cls} text-right`}
              title="Actual votes minus the expected total">
            <SortLink column="diff" align="right" ctx={ctx}>Diff</SortLink>
          </th>
        );
    }
  };
  return <>{cols.map(th)}</>;
}

function WinChance({ player, leader }: { player: SheetPlayer; leader: boolean }) {
  if (player.ineligible) return <span className="text-xs font-semibold text-muted">Ineligible</span>;
  return (
    <span className="flex items-center gap-2">
      {leader ? (
        <span
          data-leader=""
          className="cond marker-edge w-12 bg-marker py-0.5 text-center text-base leading-5 text-marker-ink"
        >
          {formatChance(player.p_win ?? 0)}
        </span>
      ) : (
        <span className="cond w-12 text-center text-base leading-5">{formatChance(player.p_win ?? 0)}</span>
      )}
    </span>
  );
}

function SummaryCells({ player, leader, counted, max, place, row }: {
  player: SheetPlayer; leader: boolean; counted: boolean; max: number; place: Place; row: number;
}) {
  const p = placeClass(place);
  const cols = columns(place, counted);
  const td = (c: Column, i: number) => {
    const pad = padFor(place, c, i, i === cols.length - 1);
    const cls = `${ruled} ${p} py-0 whitespace-nowrap ${pad}`;
    const expected = <span className="cond w-9 text-right text-lg leading-none">{one(player.expected_total)}</span>;
    switch (c) {
      case "so-far":
        return <td key={c} className={`${cls} text-right text-sm`}>{one(player.votes_so_far)}</td>;
      case "expected":
        return <td key={c} className={`${cls} text-right`}>{expected}</td>;
      case "expected-range":
        return (
          <td key={c} className={cls}>
            <span className="flex items-center gap-2.5">{expected}<RangeBar player={player} max={max} row={row} /></span>
          </td>
        );
      case "range":
        return <td key={c} className={cls}><RangeBar player={player} max={max} row={row} /></td>;
      case "win":
        return <td key={c} className={cls}><WinChance player={player} leader={leader} /></td>;
      case "top3":
        return <td key={c} className={`${cls} text-right text-sm`}>{formatChance(player.p_top3)}</td>;
      case "actual":
        return (
          <td key={c} className={`${cls} text-right`}>
            <span className="cond text-xl leading-none">{player.actual_votes ?? "–"}</span>
          </td>
        );
      case "diff":
        return (
          <td key={c} className={`${cls} text-right text-sm tabular-nums`}>
            {player.actual_votes === null ? "–" : formatMiss(player.actual_votes - player.expected_total)}
          </td>
        );
    }
  };
  return <>{cols.map(td)}</>;
}

function PlayerCell({ player, rank, medal }: { player: SheetPlayer; rank: number; medal: string | null }) {
  const club = clubFor(player.team);
  return (
    <th scope="row"
        className={`${ruled} sticky left-0 z-[2] ${medal ? WINNER_ROW : "bg-ground"} py-0 pr-2 pl-0 text-left font-normal ${PIN_EDGE}`}>
      <span className="flex w-[9.5rem] items-center gap-2 sm:w-[12.5rem]">
        <span className="cond w-5 shrink-0 text-right text-base leading-none text-muted">{rank}</span>
        {/* The club as in the games list: its code on its colour (the club's name is for screen readers). */}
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
        <span className="min-w-0 text-sm leading-[1.125rem] font-semibold">
          {player.name}
          <span className="sr-only"> ({club.name})</span>
          {medal ? (
            <MedalIcon role="img" aria-hidden={undefined} aria-label={medal}
                       className="ml-1.5 inline-block size-4 align-[-3px] text-ink" />
          ) : null}
        </span>
      </span>
    </th>
  );
}

/**
 * The count sheet: the top players by projected total as rows, the season's home-and-away rounds as columns. Played
 * rounds up to the chosen round are the model's expected votes for that game in fluoro steps (with the actual votes as
 * ink pips once the season is counted), each a link to that round's games; a heavy rule marks the chosen round; the
 * rounds after it are hatched, washed by the player's projected votes per game. Each row ends in its totals and
 * chances (straight after the name below lg). The header's round buttons re-draw the sheet after any stored round.
 */
export function CountSheet({ sheet, projectedRounds, sort, games, player, limit = SHEET_PAGE }: {
  sheet: BrownlowSheet; projectedRounds: number[]; sort?: SheetSort; games?: number; player?: string; limit?: number;
}) {
  const { season, round: asOf, counted, rounds } = sheet;
  const max = rangeScale(sheet.players);
  const ctx: HeadContext = { season, asOf, games, player, sort, limit };
  // Rank and the leader are the projection's (the API order), wherever a sort puts the row.
  const rank = new Map(sheet.players.map((p, i) => [p.player_id, i + 1]));
  // Sorted before it is cut, so a sort by actual votes brings up the season's best, wherever the model had them.
  const rows = sortPlayers(sheet.players, sort).slice(0, limit);
  const stored = new Set(projectedRounds);
  // The AFTER label reads to the right of the rule, unless the rule is near the end of the grid.
  const labelLeft = rounds.indexOf(asOf) >= rounds.length - 4;
  const after = asOf === 0 ? "After OR" : `After R${asOf}`;

  return (
    // From lg the sheet keeps the height of 20 rows (plus the heading row) and scrolls within itself, its heading row
    // pinned to the top and the player column to the left; on smaller screens it scrolls sideways in the page.
    // Its sideways scrollbar is also at the top (TopScrollbar), in reach without scrolling to the sheet's foot.
    <SheetLinks>
    <TopScrollbar edge="-mx-4 sm:mx-0"
                  className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 lg:max-h-[60rem] lg:overflow-y-auto">
      <table className="border-separate border-spacing-0 text-sm">
        <caption className="sr-only">
          {season} Brownlow count after {asOf === 0 ? "the Opening Round" : `Round ${asOf}`}: {rows.length} of the
          top {sheet.players.length} players by projected total, their expected votes each round, then votes so far,
          expected total, win and top 3 chances{counted ? " and actual votes" : ""}.
        </caption>
        {/* Head cells stick on wide screens, later ones painting over earlier: the first round's head (it carries the
            buttons' title, which overhangs the rounds after it) sits above them, the pinned Player head above all. */}
        <thead className="lg:[&_th]:sticky lg:[&_th]:top-0 lg:[&_th]:z-[3] lg:[&_th]:bg-ground
          lg:[&_th[data-title]]:z-[4] lg:[&_th:first-child]:z-[5]">
          <tr>
            <th scope="col" className={`${ruled} sticky left-0 z-[2] bg-ground pl-7 ${headBase} text-left ${PIN_EDGE}`}>
              Player
            </th>
            <SummaryHeads place="start" counted={counted} ctx={ctx} />
            {rounds.map((r, i) => {
              const chosen = r === asOf;
              return (
                <th
                  key={r}
                  scope="col"
                  aria-label={roundName(r)}
                  data-round={r}
                  data-after={chosen ? "true" : undefined}
                  data-title={i === 0 ? "true" : undefined}
                  className={`${ruled} relative h-14 w-[26px] min-w-[26px] p-0 pb-2 align-bottom lg:h-[3.75rem] ${
                    chosen ? `${afterRule} lg:after:top-6` : ""   // wide screens: the rule starts below the title
                  }`}
                >
                  {i === 0 ? (
                    // The buttons' title (wide screens, where the round heads are buttons; phones pick in a select).
                    <span aria-hidden="true" className={`absolute top-1 left-0 hidden lg:block ${headBase} pb-0`}>
                      After round
                    </span>
                  ) : null}
                  {chosen ? (
                    // Beside the rule below lg; on wide screens the title holds this space and the rule marks the round.
                    <span
                      aria-hidden="true"
                      className={`absolute top-1 text-xs lg:hidden leading-4 font-semibold tracking-wide whitespace-nowrap
                        uppercase ${
                        labelLeft ? "right-full mr-2.5" : "left-full ml-2.5"
                      }`}
                    >
                      {after}
                    </span>
                  ) : null}
                  <span
                    aria-hidden="true"
                    className={`cond flex h-6 items-center justify-center text-xs leading-none lg:hidden ${
                      chosen ? "bg-ink text-ground" : "text-muted"
                    }`}
                  >
                    {roundMark(r)}
                  </span>
                  <span className="hidden lg:flex">
                    <RoundButton season={season} round={r} chosen={chosen} enabled={stored.has(r)} sort={sort} limit={limit} />
                  </span>
                </th>
              );
            })}
            <SummaryHeads place="end" counted={counted} ctx={ctx} />
          </tr>
        </thead>
        <tbody>
          {rows.map((p, row) => (
            <tr key={p.player_id} data-player={p.name}
                className={counted && sheet.winners.includes(p.player_id) ? WINNER_ROW : undefined}>
              <PlayerCell player={p} rank={rank.get(p.player_id)!}
                          medal={counted && sheet.winners.includes(p.player_id) ? `Won the ${season} Brownlow Medal` : null} />
              <SummaryCells player={p} leader={rank.get(p.player_id) === 1} counted={counted} max={max} place="start" row={row} />
              {p.cells.map((c, col) => (
                <RoundCell key={c.round} cell={c} player={p.player_id} col={col} row={row} after={c.round === asOf} season={season} asOf={asOf}
                           counted={counted} sort={sort} limit={limit} first={c === p.cells.find((x) => x.status === "projected")} />
              ))}
              <SummaryCells player={p} leader={rank.get(p.player_id) === 1} counted={counted} max={max} place="end" row={row} />
            </tr>
          ))}
        </tbody>
      </table>
    </TopScrollbar>
    </SheetLinks>
  );
}
