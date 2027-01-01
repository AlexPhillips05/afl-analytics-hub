import Link from "@/components/link";

import { ClubSwatch } from "@/components/club-swatch";
import { FinishStrip, finishStripWidth } from "@/components/finish-strip";
import { PIN_EDGE } from "@/components/pin-edge";
import { LadderRating } from "@/components/ladder-rating";
import type { Ladder, LadderTeam } from "@/lib/api";
import {
  chance, defaultSortKey, ladderHref, nextLadderSort, ordinal, type LadderSort, type LadderSortKey,
} from "@/lib/ladder";
import { team as clubFor } from "@/lib/teams";

const num = "px-2 py-2.5 text-right whitespace-nowrap";
const headBase = "px-2 pb-2 align-bottom text-xs font-semibold tracking-wide uppercase whitespace-nowrap";
const head = `${headBase} text-right`;
const headLeft = `${headBase} text-left`;

/**
 * Places moved since the previous round, beside the rank: the arrow in `--up` green / `--down` red and the count in ink
 * (the ratings' change convention). An empty slot of the same width when the club didn't move or there is no previous
 * round, so the swatches stay in line.
 */
function Movement({ change }: { change: number | null }) {
  if (!change) return <span className="w-5 sm:w-6" aria-hidden="true" />;
  const up = change > 0;
  const n = Math.abs(change);
  const label = `${up ? "Up" : "Down"} ${n} ${n === 1 ? "place" : "places"} since last round`;
  return (
    <span data-move={change} title={label} className="w-5 text-xs font-semibold whitespace-nowrap text-ink tabular-nums sm:w-6">
      <span aria-hidden="true">
        <span className={up ? "text-up" : "text-down"}>{up ? "▲" : "▼"}</span>
        {n}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

function ClubCell({ row }: { row: LadderTeam }) {
  const club = clubFor(row.team);
  return (
    <th
      scope="row"
      className={`sticky left-0 z-[1] bg-ground py-2.5 pr-2 text-left font-semibold whitespace-nowrap sm:pr-3 ${PIN_EDGE}`}
    >
      {/* Tighter on phones (rank, movement and chip closer together) so the scrolling columns get the room. */}
      <span className="flex items-center gap-1.5 sm:gap-2.5">
        <span className="flex items-center gap-1 sm:gap-1.5">
          <span className="cond w-5 text-right text-lg leading-none text-muted sm:w-6">{row.rank}</span>
          <Movement change={row.rank_change} />
        </span>
        <ClubSwatch club={club} compactOnPhone />
        <span className="text-sm">
          <span className="sm:hidden">{club.short}</span>
          <span className="hidden sm:inline">{club.name}</span>
          <span className="sr-only sm:hidden"> ({club.name})</span>
        </span>
      </span>
    </th>
  );
}

function Divider({ label, columns, heavy }: { label: string; columns: number; heavy: boolean }) {
  return (
    <tr aria-hidden="true">
      <td colSpan={columns} className="p-0">
        <div className={`flex items-center gap-2 ${heavy ? "border-t-[3px] border-rule-strong" : "border-t border-dashed border-rule-strong"}`}>
          <span className={`sticky left-0 bg-ground py-1 pr-2 text-xs font-semibold tracking-wide text-muted uppercase ${PIN_EDGE}`}>
            {label}
          </span>
        </div>
      </td>
    </tr>
  );
}

function SortHead({ label, sortKey, sort, ladder, round, left = false, sticky = false, title, children }: {
  label: string; sortKey: LadderSortKey; sort: LadderSort; ladder: Ladder; round?: number; left?: boolean; sticky?: boolean;
  title?: string; children?: React.ReactNode;
}) {
  const active = sort.key === sortKey;
  const href = ladderHref({ season: ladder.season, round, sort: nextLadderSort(sort, sortKey), defaultKey: defaultSortKey(ladder) });
  const cls = sticky
    ? `sticky left-0 z-[1] bg-ground pb-2 text-left text-xs font-semibold tracking-wide uppercase ${PIN_EDGE}`
    : left ? headLeft : head;
  return (
    <th scope="col" className={`${cls} ${active ? "text-ink" : "text-muted"}`} title={title}
        aria-sort={active ? (sort.dir === "desc" ? "descending" : "ascending") : "none"}>
      <Link href={href} scroll={false} className="underline-offset-2 hover:text-ink hover:underline">
        {children ?? label}
      </Link>
      {active ? <span aria-hidden="true" className="ml-0.5">{sort.dir === "desc" ? "▼" : "▲"}</span> : null}
    </th>
  );
}

/**
 * The ladder as a ruled table: rank and club (pinned when the table scrolls sideways on phones), then points and
 * percentage; when the season is projected, projected points and percentage (matching them), then projected wins; the club's rating (points vs average or
 * Elo, per the Points | Elo switch); the finals, top-4, first and flag chances and each club's finish strip; then the rest
 * of the actual record. Every heading but the strip sorts (the page reads `sort` from the URL and passes the rows
 * already sorted); only the sorted column has the condensed voice. A heavy rule marks the finals line (the Wildcard
 * round counts as finals) and a dashed one the top 4, in the default order only.
 */
export function LadderTable({ ladder, sort, round }: { ladder: Ladder; sort: LadderSort; round?: number }) {
  const projected = ladder.teams.some((t) => t.projection);
  const finishedCol = ladder.teams.some((t) => t.finished !== null);
  const flag = ladder.teams.some((t) => t.projection?.premier != null);
  const columns = (projected ? 16 : 9) + (flag ? 1 : 0) + (finishedCol ? 1 : 0);
  const carried = ladder.status === "pre-season";
  const h = { sort, ladder, round };
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          {ladder.season} ladder{projected ? ", with the projected finish" : ""}
        </caption>
        <thead>
          <tr className="border-b">
            <SortHead {...h} sticky sortKey="club" label="Club" />
            <SortHead {...h} sortKey="pts" label="Pts" />
            <SortHead {...h} sortKey="pct" label="%" />
            {projected ? (
              <>
                <SortHead {...h} sortKey="projpts" label="Proj Pts">
                  <abbr title="Projected points" className="no-underline">Proj Pts</abbr>
                </SortHead>
                <SortHead {...h} sortKey="projpct" label="Proj %">
                  <abbr title="Projected percentage" className="no-underline">Proj %</abbr>
                </SortHead>
                <SortHead {...h} sortKey="projw" label="Proj W">
                  <abbr title="Projected wins" className="no-underline">Proj W</abbr>
                </SortHead>
              </>
            ) : null}
            <SortHead
              {...h}
              sortKey="rating"
              label="Rating"
              title={carried ? `Carried into ${ladder.season}: last season's rating, pulled part of the way back to average` : undefined}
            />
            {projected ? (
              <>
                <SortHead {...h} sortKey="finals" label="Finals" />
                <SortHead {...h} sortKey="top4" label="Top 4" />
                <SortHead {...h} sortKey="first" label="1st" />
                {flag ? <SortHead {...h} sortKey="flag" label="Flag" title="Chance of winning the premiership" /> : null}
                <th scope="col" className={`${headLeft} text-muted`}>
                  Finishing position %
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex justify-between font-normal tracking-normal normal-case"
                    style={{ width: finishStripWidth(ladder.teams.length) }}
                  >
                    <span>1st</span>
                    <span>{ordinal(ladder.teams.length)}</span>
                  </span>
                </th>
              </>
            ) : null}
            {finishedCol ? <SortHead {...h} sortKey="finished" label="Finished" /> : null}
            <SortHead {...h} sortKey="p" label="P" />
            <SortHead {...h} sortKey="w" label="W" />
            <SortHead {...h} sortKey="l" label="L" />
            <SortHead {...h} sortKey="d" label="D" />
            <th scope="col" className="w-full" aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {ladder.teams.map((row) => (
            <Rows key={row.team} row={row} ladder={ladder} projected={projected} flag={flag} finishedCol={finishedCol} columns={columns} sort={sort} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Rows({ row, ladder, projected, flag, finishedCol, columns, sort }: {
  row: LadderTeam; ladder: Ladder; projected: boolean; flag: boolean; finishedCol: boolean; columns: number; sort: LadderSort;
}) {
  const p = row.projection;
  const loud = (k: LadderSortKey) => (sort.key === k ? " cond text-lg" : "");
  return (
    <>
      <tr data-club={row.team} className="border-b">
        <ClubCell row={row} />
        <td className={`${num}${loud("pts")}`}>{row.points}</td>
        <td className={`${num}${loud("pct")}`}>{row.played === 0 ? "–" : row.percentage.toFixed(1)}</td>
        {projected ? (
          <>
            <td className={`${num}${loud("projpts")}`}>{p ? p.expected_points.toFixed(1) : "–"}</td>
            <td className={`${num}${loud("projpct")}`}>{p ? p.expected_percentage.toFixed(1) : "–"}</td>
            <td className={`${num}${loud("projw")}`}>{p ? p.expected_wins.toFixed(1) : "–"}</td>
          </>
        ) : null}
        <LadderRating
          className={`${num}${loud("rating")}`}
          rating={row.rating}
          pointsPerElo={ladder.points_per_elo}
          carriedInto={ladder.status === "pre-season" ? ladder.season : null}
        />
        {projected ? (
          <>
            <td className={`${num}${loud("finals")}`}>{p ? chance(p.finals) : "–"}</td>
            <td className={`${num}${loud("top4")}`}>{p ? chance(p.top4) : "–"}</td>
            <td className={`${num}${loud("first")}`}>{p ? chance(p.first) : "–"}</td>
            {flag ? <td className={`${num}${loud("flag")}`}>{p?.premier != null ? chance(p.premier) : "–"}</td> : null}
            <td className="px-2 py-2.5">
              {p ? <FinishStrip positions={p.positions} finalsSpots={ladder.finals_spots} row={row.rank - 1} /> : null}
            </td>
          </>
        ) : null}
        {finishedCol ? <td className={`${num}${loud("finished")}`}>{row.finished ? ordinal(row.finished) : "–"}</td> : null}
        <td className={`${num} text-muted${loud("p")}`}>{row.played}</td>
        <td className={`${num}${loud("w")}`}>{row.wins}</td>
        <td className={`${num}${loud("l")}`}>{row.losses}</td>
        <td className={`${num}${loud("d")}`}>{row.draws}</td>
        <td />
      </tr>
      {sort.isDefault && row.rank === 4 && ladder.finals_spots > 4 ? <Divider label="Top 4" columns={columns} heavy={false} /> : null}
      {sort.isDefault && row.rank === ladder.finals_spots ? <Divider label="Finals line" columns={columns} heavy /> : null}
    </>
  );
}
