import Link from "@/components/link";

import { linkClass } from "@/components/fantasy-board";
import { ClubChip } from "@/components/club-swatch";
import { Notice } from "@/components/notice";
import { PIN_EDGE } from "@/components/pin-edge";
import { SortArrow } from "@/components/sort-arrow";
import { TopScrollbar } from "@/components/top-scrollbar";
import type { RoleBoard, RoleCell, RolePlayer } from "@/lib/api";
import { PHONE_NAME_BUDGET, shortName } from "@/lib/fantasy";
import {
  activeSort, bandLabels, cellStep, pairOf, ROLES_PAGE, formatAvg, formatShare, rolesHref, shadedBy, shareDigits, type RolesParams, type RolesSort,
  type ShadeStep,
} from "@/lib/roles";
import { team } from "@/lib/teams";

// Share steps red -> orange -> yellow -> green (the --share-* tokens; developer's call, 2026-12-24: the fluoro washes
// blurred together). Recorded stats, so never fluoro. Text stays ink: pastel fills in light mode, deep ones in dark.
export const SHADE: Record<ShadeStep, string> = {
  0: "",
  1: "bg-share-1",
  2: "bg-share-2",
  3: "bg-share-3",
  4: "bg-share-4",
};
const STAT_CAPTION: Record<RoleBoard["stat"], string> = {
  fantasy: "AFL Fantasy points", cba: "Centre bounce attendances", kickins: "Kick-ins and kick-ins played on", ruck: "Ruck contests",
};
const NOUN: Record<RoleBoard["stat"], string> = {
  fantasy: "fantasy score", cba: "centre bounce attendance", kickins: "kick-in", ruck: "ruck contest",
};
const head = "border-b border-rule pb-2 align-bottom text-xs font-semibold tracking-wide uppercase whitespace-nowrap text-muted";
export const ruled = "border-b border-rule";
const num = `${ruled} px-1.5 py-1.5 text-right tabular-nums whitespace-nowrap`;
// 32px rounds: with 25 of them the whole season fits a 1280px screen (Player 11.5rem, Gms, Avg, PO%/HO%, then rounds).
// From 1280px a grid of 12+ rounds stretches to the page (fixed layout: the round columns share what is left), so a
// wide monitor has no empty band at the right; a short early-season grid keeps its 32px columns.
export const ROUND_W = "w-8 min-w-8";
export const STRETCH_ROUNDS = 12;
export const roundCell = `${ruled} h-8 ${ROUND_W} px-0 text-center text-xs tabular-nums whitespace-nowrap`;

export function roundName(label: string) {
  return label === "OR" ? "Opening Round" : label;
}

export function SortHead({ label, sort, params, className = "", tight = false }: {
  label: string; sort: RolesSort; params: RolesParams; className?: string; tight?: boolean;
}) {
  const current = activeSort(params) === sort;
  const dir = current ? (params.dir === "desc" ? "asc" : "desc") : sort === "player" || sort === "club" ? "asc" : "desc";
  const href = rolesHref(params, { sort, dir });
  return (
    <th scope="col" aria-sort={current ? (params.dir === "asc" ? "ascending" : "descending") : undefined}
        className={`${head} ${className}`}>
      <Link href={href} scroll={false} className="hover:text-ink focus-visible:outline-2 focus-visible:outline-focus">
        {label}{current ? <SortArrow dir={params.dir} tight={tight} /> : null}
      </Link>
    </th>
  );
}

function Cell({ cell, label, board, params }: { cell: RoleCell; label: string; board: RoleBoard; params: RolesParams }) {
  const name = roundName(label);
  if (cell.status === "bye") {
    return <td className={roundCell} aria-label={`${name}: bye`}><span className="text-xs leading-none text-muted">B</span></td>;
  }
  if (cell.status === "dnp") {
    return (
      <td className={roundCell} aria-label={`${name}: did not play`}>
        <span className="inline-block size-2 ring-[1.5px] ring-muted ring-inset" />
      </td>
    );
  }
  // By share whatever the switch shows (so the colour means the same thing), except fantasy points under Count: by score.
  const step = cellStep(cell, board.stat, params.show);
  const pair = pairOf(board.stat);
  if (pair && params.show === "count") {
    const second = (cell[pair.second] as number | null) ?? 0;
    const spoken = cell.count === null ? "not recorded"
      : `${cell.count} ${cell.count === 1 ? pair.one : pair.many}, ${second} ${pair.then}`;
    return (
      <td className={`${roundCell} ${SHADE[step]}`} aria-label={`${name}: ${spoken}`}>
        {cell.count === null ? "—" : <Pair first={cell.count} second={second} />}
      </td>
    );
  }
  const text = params.show === "count" ? (cell.count === null ? "—" : String(cell.count))
    : formatShare(cell.share, shareDigits(board.stat));
  return <td className={`${roundCell} ${SHADE[step]}`}>{text}</td>;
}

// From 640px a name up to this long is shown whole; a longer one takes its initial ("L. Davies-Uniacke") so the
// pinned column stays 11.5rem and the season fits the screen.
const WIDE_NAME_BUDGET = 16;

/** The two figures of a kick-in or ruck cell, stacked (the first over the second, smaller), so "88/37" fits a 32px
 * round column. */
function Pair({ first, second }: { first: number | string; second: number | string }) {
  return (
    <span data-pair className="flex flex-col items-center leading-none">
      <span>{first}</span>
      <span className="text-[10px]">{second}</span>
    </span>
  );
}

function PlayerName({ name }: { name: string }) {
  // A lone initial never breaks from the surname ("J. Newcombe" on one line); a hyphen still may on phones.
  const nb = (n: string) => n.replace(". ", ".\u00a0");
  const short = nb(shortName(name));
  const wide = nb(shortName(name, WIDE_NAME_BUDGET));
  if (short === name) return <>{name}</>;
  return (
    <>
      <span aria-hidden="true" className={`sm:hidden ${short.length > PHONE_NAME_BUDGET ? "text-[0.8125rem]" : ""}`}>{short}</span>
      <span aria-hidden="true" className="hidden sm:inline">{wide}</span>
      <span className="sr-only">{name}</span>
    </>
  );
}

/** The marks, explained before the grid is read (as the count sheet's key). */
function RolesKey({ stat, show }: { stat: RoleBoard["stat"]; show: RolesParams["show"] }) {
  const pair = show === "count" ? pairOf(stat) : null;
  const item = "flex items-center gap-2 whitespace-nowrap";
  const swatch = "inline-block h-4 w-[18px] shrink-0 shadow-[inset_0_0_0_1px_var(--rule)]";
  return (
    <ul aria-label="Key to the grid" className="flex flex-wrap gap-x-6 gap-y-2 text-xs leading-4 text-muted">
      <li className={item}>{shadedBy(stat, show)}</li>
      {bandLabels(stat, show).map((label, i) => (
        <li key={label} className={item}>
          <span aria-hidden="true" className={`${swatch} ${SHADE[(i + 1) as ShadeStep]}`} />
          {label}
        </li>
      ))}
      {pair ? (
        <li className={item}>
          <span aria-hidden="true" className="font-semibold text-ink tabular-nums"><Pair first={pair.sample[0]} second={pair.sample[1]} /></span>
          {pair.key}
        </li>
      ) : null}
      <li className={item}>
        <span aria-hidden="true" className="w-[18px] text-center leading-none">B</span> Bye
      </li>
      <li className={item}>
        <span aria-hidden="true" className="flex w-[18px] justify-center">
          <span className="size-2 ring-[1.5px] ring-muted ring-inset" />
        </span>
        Didn&apos;t play
      </li>
    </ul>
  );
}

/** One row per player, one column per round; the name stays pinned while the rounds scroll sideways. */
export function RolesGrid({ board, players, params, total = players.length }: {
  board: RoleBoard; players: RolePlayer[]; params: RolesParams; total?: number;   // total: rows before the All clubs limit
}) {
  if (players.length === 0) {
    if (params.q) {
      return (
        <Notice title={`No players match “${params.q}”`}>
          <Link href={rolesHref(params, { q: undefined })} className={linkClass}>Clear the search</Link>
        </Notice>
      );
    }
    return <Notice title={`No players with a recorded ${NOUN[board.stat]} this season`}>{null}</Notice>;
  }
  const kickins = board.stat === "kickins";
  const pair = pairOf(board.stat);
  const counts = params.show === "count";
  const stretch = board.rounds.length >= STRETCH_ROUNDS;
  const roundW = stretch ? `${ROUND_W} xl:w-auto` : ROUND_W;
  return (
    // As the Brownlow count sheet: from lg the grid keeps a fixed height and scrolls within itself, its heading row pinned
    // to the top and the player column to the left (hundreds of rows would otherwise leave the round heads behind); on
    // smaller screens it scrolls sideways in the page. Its sideways scrollbar is also at the top (TopScrollbar).
    <>
    <RolesKey stat={board.stat} show={params.show} />
    <TopScrollbar edge="-mx-4 sm:mx-0"
                  className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 lg:max-h-[60rem] lg:overflow-y-auto">
      <table className={`border-separate border-spacing-0 text-sm ${stretch ? "xl:w-full xl:table-fixed" : ""}`}>
        <caption className="sr-only">
          {STAT_CAPTION[board.stat]}{counts ? " (count)" : " (share of the club's)"} by round,{" "}
          {board.season}: {players.length} players.
        </caption>
        {/* Head cells stick on wide screens; the pinned Player head paints above the rest. */}
        <thead className="lg:[&_th]:sticky lg:[&_th]:top-0 lg:[&_th]:z-[3] lg:[&_th]:bg-ground lg:[&_th:first-child]:z-[4]">
          <tr>
            <SortHead label="Player" sort="player" params={params}
                      className={`sticky left-0 z-[2] bg-ground pr-2 text-left sm:w-[11.5rem] sm:min-w-[11.5rem] ${PIN_EDGE}`} />
            <SortHead label="Gms" sort="games" params={params} className="px-1.5 text-right xl:w-10" />
            <SortHead label={kickins && counts ? "KI/game" : "Avg"} sort="avg" params={params} className="px-1.5 text-right xl:w-16" />
            {pair ? <SortHead label={pair.head} sort={pair.sort} params={params} className="px-1.5 text-right xl:w-12" /> : null}
            {board.rounds.map((r) => (
              <SortHead key={r.round} label={r.label} sort={`r${r.round}`} params={params} tight
                        className={`${roundW} px-0 text-center`} />
            ))}
          </tr>
        </thead>
        <tbody>
          {players.map((p) => {
            const club = team(p.team);
            return (
              <tr key={p.player_id} data-player={p.player_id}>
                <th scope="row" className={`${ruled} sticky left-0 z-[1] bg-ground py-1 pr-2 text-left font-semibold sm:whitespace-nowrap ${PIN_EDGE}`}>
                  {/* The club chip leads the name, so it stays in view while the rounds scroll on phones. */}
                  <span className="flex items-center gap-2">
                    <ClubChip club={club} />
                    <span><PlayerName name={p.name} /><span className="sr-only">, {club.name}</span></span>
                  </span>
                </th>
                <td className={num}>{p.games}</td>
                <td className={`${num} font-semibold`}>
                  {counts ? formatAvg(p.avg_count) : formatShare(p.avg_share, shareDigits(board.stat))}
                </td>
                {pair ? <td className={num}>{formatShare(p[pair.rate] as number | null)}</td> : null}
                {p.cells.map((c, i) => (
                  <Cell key={c.round} cell={c} label={board.rounds[i].label} board={board} params={params} />
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </TopScrollbar>
    {total > players.length ? (
      <Link href={rolesHref(params, { limit: params.limit + ROLES_PAGE })} scroll={false} className={`${linkClass} self-start`}>
        Show {Math.min(ROLES_PAGE, total - players.length)} more ({total - players.length} not shown)
      </Link>
    ) : null}
    </>
  );
}
