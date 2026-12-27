import { ClubChip } from "@/components/fantasy-round-games";
import { PIN_EDGE } from "@/components/pin-edge";
import { roundCell, roundName, ROUND_W, ruled, SortHead, STRETCH_ROUNDS } from "@/components/roles-grid";
import { TopScrollbar } from "@/components/top-scrollbar";
import type { DvpBoard, DvpFigures, DvpPosition, DvpTeam } from "@/lib/api";
import {
  band, cellOf, DVP_COLUMNS, DVP_KEY, type DvpBand, formatFigure, ranks, shown, sortClubs, summaryOf,
} from "@/lib/dvp";
import { ordinal } from "@/lib/ladder";
import type { RolesParams } from "@/lib/roles";
import { team } from "@/lib/teams";

// Its own two-sided scale, not the share steps: those run from a little to a lot (yellow is second highest), this either
// side of a player's usual score. The same two strengths each side; about usual has no fill.
const FILL: Record<DvpBand, string> = {
  "much-less": "bg-below-2", less: "bg-below-1", same: "", more: "bg-above-1", "much-more": "bg-above-2",
};
/** No difference to go by: no fill. */
const fill = (f: DvpFigures, digits: number) => (f.diff === null ? "" : FILL[band(f.diff, digits)]);
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

function Key({ rounds }: { rounds: boolean }) {
  const item = "flex items-center gap-2 whitespace-nowrap";
  return (
    <ul aria-label="Key to the table" className="flex flex-wrap gap-x-6 gap-y-2 text-xs leading-4 text-muted">
      <li className={item}>Points above or below their usual scores:</li>
      {DVP_KEY.map(({ band: b, label }) => (
        <li key={b} className={item}>
          <span aria-hidden="true" className={`inline-block h-4 w-[18px] shrink-0 shadow-[inset_0_0_0_1px_var(--rule)] ${FILL[b]}`} />
          {label}
        </li>
      ))}
      <li className={item}>
        {rounds ? <><span aria-hidden="true" className="w-[18px] text-center leading-none">B</span> Bye</> : "1st: best match-up"}
      </li>
    </ul>
  );
}

function Club({ name }: { name: string }) {
  const club = team(name);
  return (
    <span className="flex items-center gap-2">
      <ClubChip club={club} colour={club.colour} />
      <span className="whitespace-nowrap max-sm:sr-only">{club.name}</span>
    </span>
  );
}

/** Every position at a glance: each club's figure over its place. Fits a phone (clubs are their code there). */
function Summary({ board, params }: { board: DvpBoard; params: RolesParams }) {
  const places = new Map(DVP_COLUMNS.map((c) => [c.position, ranks(board, c.position, params)]));
  return (
    <table className="w-full max-w-[56rem] table-fixed border-separate border-spacing-0 text-sm">
      <caption className="sr-only">
        AFL Fantasy scoring against each club by position, {board.season}{params.last ? `, last ${params.last} games` : ""}
      </caption>
      <thead>
        <tr>
          <SortHead label="Club" sort="club" params={params} className="w-14 text-left sm:w-[15rem]" />
          {DVP_COLUMNS.map((c) => (
            <SortHead key={c.position} label={c.label} sort={c.sort} params={params} className="px-1 text-center" tight />
          ))}
        </tr>
      </thead>
      <tbody>
        {sortClubs(board, params).map((t) => (
          <tr key={t.team} data-club={t.team}>
            <th scope="row" className={`${ruled} pr-2 text-left font-semibold`}><Club name={t.team} /></th>
            {DVP_COLUMNS.map((c) => {
              const f = summaryOf(t, c.position, params);
              const place = places.get(c.position)!.get(t.team);
              return (
                <td key={c.position} title={count(f.scores, "score")}
                    className={`${ruled} h-11 px-1 text-center tabular-nums whitespace-nowrap ${fill(f, 1)}`}>
                  <span className="flex flex-col items-center gap-0.5 leading-none">
                    <span className="font-semibold">{formatFigure(shown(f, params), params, 1)}</span>{" "}
                    {place === undefined ? null : <span className="text-[11px]">{ordinal(place)}</span>}
                  </span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
      {params.show === "count" ? (
        <tfoot>
          <tr className="text-xs text-muted">
            <th scope="row" className="pt-2 text-left font-semibold">
              <span className="sm:hidden">Avg</span><span className="max-sm:hidden">League average, season</span>
            </th>
            {DVP_COLUMNS.map((c) => (
              <td key={c.position} className="pt-2 text-center tabular-nums">{formatFigure(board.league[c.position], params, 1)}</td>
            ))}
          </tr>
        </tfoot>
      ) : null}
    </table>
  );
}

function RoundCells({ team: t, position, board, params }: {
  team: DvpTeam; position: DvpPosition; board: DvpBoard; params: RolesParams;
}) {
  return cellOf(t, position).rounds.map((f, i) => {
    const { round, label } = board.rounds[i];
    if (f.opponent === null) {
      return <td key={round} className={roundCell} aria-label={`${roundName(label)}: bye`}><span className="text-muted">B</span></td>;
    }
    const text = formatFigure(shown(f, params), params, 0);
    const about = `${roundName(label)} v ${team(f.opponent).name}: ${text === "—" ? "no figure" : text}, ${count(f.scores, "score")}`;
    return <td key={round} className={`${roundCell} ${fill(f, 0)}`} aria-label={about} title={about}>{text}</td>;
  });
}

/** One position, round by round: the club stays pinned while the rounds scroll sideways, as the player grids. */
function Rounds({ position, board, params }: { position: DvpPosition; board: DvpBoard; params: RolesParams }) {
  const stretch = board.rounds.length >= STRETCH_ROUNDS;
  const total = (f: DvpFigures) => (
    <td title={count(f.scores, "score")} className={`${ruled} h-8 px-1.5 text-center font-semibold tabular-nums ${fill(f, 1)}`}>
      {formatFigure(shown(f, params), params, 1)}
    </td>
  );
  return (
    <TopScrollbar edge="-mx-4 sm:mx-0" className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
      <table className={`border-separate border-spacing-0 text-sm ${stretch ? "xl:w-full xl:table-fixed" : ""}`}>
        <caption className="sr-only">AFL Fantasy scoring by {position} players against each club by round, {board.season}</caption>
        <thead>
          <tr>
            <SortHead label="Club" sort="club" params={params}
                      className={`sticky left-0 z-[2] bg-ground pr-2 text-left sm:w-[13.5rem] sm:min-w-[13.5rem] ${PIN_EDGE}`} />
            <SortHead label="Avg" sort="avg" params={params} className="px-1.5 text-center xl:w-14" tight />
            <SortHead label="Last 5" sort="last" params={params} className="px-1.5 text-center xl:w-16" tight />
            {board.rounds.map((r) => (
              <SortHead key={r.round} label={r.label} sort={`r${r.round}`} params={params} tight
                        className={`${ROUND_W} ${stretch ? "xl:w-auto" : ""} px-0 text-center`} />
            ))}
          </tr>
        </thead>
        <tbody>
          {sortClubs(board, params).map((t) => {
            const cell = cellOf(t, position);
            return (
              <tr key={t.team} data-club={t.team}>
                <th scope="row" className={`${ruled} sticky left-0 z-[1] bg-ground py-1 pr-2 text-left font-semibold ${PIN_EDGE}`}>
                  <Club name={t.team} />
                </th>
                {total(cell.season)}
                {total(cell.last)}
                <RoundCells team={t} position={position} board={board} params={params} />
              </tr>
            );
          })}
        </tbody>
      </table>
    </TopScrollbar>
  );
}

/** Defence vs position: the summary of every position, or one position round by round (`pos` in the URL). */
export function DvpTable({ board, params }: { board: DvpBoard; params: RolesParams }) {
  return (
    <>
      <Key rounds={params.pos !== undefined} />
      {params.pos ? <Rounds position={params.pos} board={board} params={params} /> : <Summary board={board} params={params} />}
    </>
  );
}
