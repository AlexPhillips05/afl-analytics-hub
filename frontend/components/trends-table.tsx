import Link from "@/components/link";

import { linkClass } from "@/components/fantasy-board";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { ClubChip } from "@/components/fantasy-round-games";
import { Notice } from "@/components/notice";
import type { TrendBoard, TrendRow } from "@/lib/api";
import { PHONE_NAME_BUDGET, roundLabel, shortName } from "@/lib/fantasy";
import { team } from "@/lib/teams";
import {
  agrees, formatGap, formatMeasure, MEASURE_LABELS, PAGE, rankingsPlayerHref, trendsHref,
  type TrendsParams,
} from "@/lib/trends";

const PP = new Set(["time_on_ground", "cba_share", "kick_in_share", "hitout_share"]);
const head = "pb-2 align-bottom text-xs font-semibold tracking-wide uppercase whitespace-nowrap text-muted";
const cell = "border-b border-rule py-2 align-middle";
const numBase = `${cell} text-right tabular-nums`;
const num = `${numBase} pr-4`;
const numLast = `${numBase} pr-0`; // the last column: no trailing padding
/** One driver: the measure, then season → recent. Phones put the values under the label so the ranking stays on screen. */
function Driver({ d }: { d: TrendRow["drivers"][number] }) {
  return (
    <span className="block py-0.5 leading-[1.125rem] sm:whitespace-nowrap">
      <span className="block whitespace-nowrap sm:inline">{MEASURE_LABELS[d.measure] ?? d.measure}</span>{" "}
      <span className="block whitespace-nowrap tabular-nums sm:inline">
        {formatMeasure(d.measure, d.season)} → {formatMeasure(d.measure, d.recent)}
      </span>
    </span>
  );
}

/** The whole name from 640px; phones show the short form ("J. De Goey") when it won't fit. Never an ellipsis. */
function PlayerName({ name }: { name: string }) {
  const short = shortName(name);
  if (short === name) return <>{name}</>;
  return (
    <>
      <span aria-hidden="true" className={`sm:hidden ${short.length > PHONE_NAME_BUDGET ? "text-[0.8125rem]" : ""}`}>
        {short}
      </span>
      <span aria-hidden="true" className="hidden sm:inline">{name}</span>
      <span className="sr-only">{name}</span>
    </>
  );
}

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}`;

function Impact({ row, ranking }: { row: TrendRow; ranking: TrendBoard["ranking"] }) {
  if (ranking === "impact" && row.impact !== null) {
    // The model's call: the fluoro marker (DESIGN.md: fluoro is the model's voice).
    return <span className="marker-edge bg-marker px-1.5 py-0.5 font-semibold text-marker-ink">{signed(row.impact)}</span>;
  }
  return <span className="text-muted">{row.impact === null ? "—" : signed(row.impact)}</span>;
}

function ModelCue({ row, direction }: { row: TrendRow; direction: TrendBoard["direction"] }) {
  const a = agrees(row, direction);
  if (a === null) return null;
  return <span className="ml-2 text-xs whitespace-nowrap text-muted">{a ? "model agrees" : "model doesn’t"}</span>;
}

/** The ranked list for the chosen view and direction, with "Show more" in steps of 30. */
export function TrendsTable({ board, params }: { board: TrendBoard; params: TrendsParams }) {
  const movers = board.view === "movers";
  const measure = board.measure ?? "fantasy_points";
  const what = board.direction === "up" ? "trending up" : "trending down";
  if (board.rows.length === 0) {
    const filtered = params.q || params.position !== "ALL";
    if (filtered) {
      const title = params.q
        ? `No player matching “${params.q}” is ${what}`
        : `No ${params.position} players are ${what}`;
      const clear = params.q ? trendsHref(params, { q: undefined }) : trendsHref(params, { position: "ALL" });
      return (
        <Notice title={title}>
          <Link href={clear} className={linkClass}>{params.q ? "Clear the search" : "Show all positions"}</Link>
        </Notice>
      );
    }
    return (
      <Notice title={`No players are ${what}`}>
        {board.round === -1
          ? "No listed player finished last season with a change in this direction."
          : "Trends start from a player's 3rd game."}
      </Notice>
    );
  }
  const label = MEASURE_LABELS[measure];
  const caption = board.ranking === "size"
    ? `Ranked by size of change: how far each player's last ${board.window} games${board.round === -1 ? " of last season" : ""} `
      + "moved from his season average, in multiples of that measure's usual swing."
    : movers
      ? "Ranked by lasting impact: the expected change in his fantasy average over the next 5 games. It includes the "
        + "usual drift toward typical scoring. Only players whose own recent change is worth at least a point and "
        + "who have played lately are listed."
      : `Ranked by the change in ${label}: last ${board.window} games against the season${
        PP.has(measure) ? ", in percentage points. 37% → 64% is +27 percentage points" : ""}.`;
  const early = board.rows.some((r) => r.prior_games > 0);
  // The cue beside Projected avg, said once.
  const cue = movers || measure === "fantasy_points"
    ? " “Model agrees”: the projected average sits on the trend’s side of his season average." : "";
  // Hide the impact column in the measure views when the model has no call for any row.
  const showImpact = movers || board.rows.some((r) => r.impact !== null);
  const rankHead = board.ranking === "size" ? "Size of change" : "Lasting impact";
  const rankCell = (r: TrendRow) => (
    <td className={movers ? num : numLast}>
      {board.ranking === "size" ? `${r.unusual.toFixed(1)}×` : <Impact row={r} ranking={board.ranking} />}
    </td>
  );
  // The ranking's head may wrap on phones ("Size of / change") so the column stays as narrow as its numbers.
  const rankHeadCell = (
    <th scope="col" className={`${head} ${movers ? "pr-4" : ""} text-right max-sm:whitespace-normal`}>
      {rankHead}
    </th>
  );
  return (
    <section className="flex flex-col gap-3" aria-labelledby="trends-heading">
      <h2 id="trends-heading" className="sr-only">{`${movers ? "Biggest movers" : label}, ${what}`}</h2>
      <p className="max-w-[90ch] text-sm text-muted">
        {caption}
        {/* Phones start with Projected avg off-screen, and its cue reads "model agrees" on its own: said from 640px. */}
        {cue ? <span className="hidden sm:inline">{cue}</span> : null}
      </p>
      {early ? (
        <p className="max-w-[90ch] text-sm text-muted">
          {`Early season: a player's season average includes his last games of ${board.season - 1} until he has ${
            board.window + 3} games this season. Trends are most meaningful once players have about 8 games.`}
        </p>
      ) : null}
      <div className="overflow-x-auto">
        <table aria-labelledby="trends-heading" className="w-full border-collapse text-sm sm:min-w-[52rem]">
          <thead>
            <tr>
              <th scope="col" className={`${head} w-7 pr-2 text-right sm:w-10 sm:pr-3`}>#</th>
              <th scope="col" className={`${head} sticky left-0 z-[1] bg-ground pr-3 text-left sm:pr-4`}>Player</th>
              <th scope="col" className={`${head} pr-3 text-left max-sm:hidden sm:pr-4`}>Positions</th>
              {movers ? (
                <>
                  <th scope="col" className={`${head} pr-3 text-left sm:pr-4`}>Driver</th>
                  {rankHeadCell}
                </>
              ) : <th scope="col" className={`${head} pr-4 text-right`}>{PP.has(measure) ? "Change (% points)" : "Change"}</th>}
              <th scope="col" className={`${head} pr-4 text-right max-sm:whitespace-normal`}>
                {movers ? "Season avg" : `Season: ${label}`}
              </th>
              <th scope="col" className={`${head} pr-4 text-right`}>{`Last ${board.window}`}</th>
              {movers ? null : <th scope="col" className={`${head} pr-4 text-right`}>Games</th>}
              <th scope="col" className={`${head} ${movers || !showImpact ? "" : "pr-4"} text-right`}>Projected avg</th>
              {!movers && showImpact ? rankHeadCell : null}
            </tr>
          </thead>
          <tbody>
            {board.rows.map((r) => {
              const club = team(r.team);
              return (
                <tr key={r.player_id} data-player={r.player_id}>
                  <td className={`${numBase} w-7 pr-2 text-muted sm:w-10 sm:pr-3`}>{r.rank}</td>
                  <th scope="row"
                      className={`${cell} sticky left-0 z-[1] bg-ground pr-3 text-left font-semibold sm:pr-4`}>
                    {/* Phones: the name on its own line, the chip and position chips under it (Positions is a column
                        only from 640px), so the pinned column stays narrow and Driver and the ranking fit beside it. */}
                    <span className="grid w-[7.25rem] grid-cols-[auto_1fr] items-center gap-x-1.5 gap-y-1
                      sm:flex sm:w-auto sm:gap-2">
                      <span className="col-span-2 row-start-1 min-w-0 leading-[1.125rem] sm:order-2">
                        <span className="sr-only">{`${club.name}: `}</span>
                        <Link href={rankingsPlayerHref(board.season, board.round, r.player_id)}
                              className="hover:underline sm:whitespace-nowrap">
                          <PlayerName name={r.name} />
                        </Link>
                      </span>
                      <span className="row-start-2 flex sm:order-1"><ClubChip club={club} colour={club.colour} /></span>
                      <span data-phone-positions="" className="row-start-2 flex flex-wrap gap-1 sm:hidden">
                        <FantasyPositionTags positions={r.positions} />
                      </span>
                    </span>
                    {board.round >= 0 && r.games_missed >= 1 && r.last_round !== null ? (
                      <span className="mt-0.5 block text-xs font-normal text-muted">
                        {`Last played ${roundLabel(r.last_round)}`}
                      </span>
                    ) : null}
                  </th>
                  <td className={`${cell} pr-3 max-sm:hidden sm:pr-4`}><FantasyPositionTags positions={r.positions} /></td>
                  {movers ? (
                    <>
                      <td className={`${cell} pr-3 sm:pr-4`}>
                        {r.drivers.map((d) => <Driver key={d.measure} d={d} />)}
                      </td>
                      {rankCell(r)}
                    </>
                  ) : <td className={num}>{formatGap(measure, r.gap)}</td>}
                  <td className={num}>{formatMeasure(measure, r.season_value)}</td>
                  <td className={num}>{formatMeasure(measure, r.recent_value)}</td>
                  {movers ? null : <td className={num}>{r.games}</td>}
                  <td className={movers || !showImpact ? numLast : num}>
                    {r.projected_avg === null ? "—" : r.projected_avg.toFixed(1)}
                    {movers || measure === "fantasy_points" ? <ModelCue row={r} direction={board.direction} /> : null}
                  </td>
                  {!movers && showImpact ? rankCell(r) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {board.total > board.rows.length ? (
        <Link href={trendsHref(params, { limit: params.limit + PAGE })} scroll={false} className={linkClass}>
          Show more ({board.total - board.rows.length} more)
        </Link>
      ) : null}
      <p className="sr-only">{`After ${roundLabel(board.round)}`}</p>
    </section>
  );
}
