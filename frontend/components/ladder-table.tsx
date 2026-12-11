import Link from "next/link";

import { ClubSwatch } from "@/components/club-swatch";
import { FinishStrip, finishStripWidth } from "@/components/finish-strip";
import type { Ladder, LadderTeam } from "@/lib/api";
import { chance, ordinal } from "@/lib/ladder";
import { formatRating } from "@/lib/ratings";
import { team as clubFor } from "@/lib/teams";

const num = "px-2 py-2.5 text-right whitespace-nowrap";
const headBase = "px-2 pb-2 align-bottom text-xs font-semibold tracking-wide text-muted uppercase whitespace-nowrap";
const head = `${headBase} text-right`;
const headLeft = `${headBase} text-left`;

function ClubCell({ row }: { row: LadderTeam }) {
  const club = clubFor(row.team);
  return (
    <th
      scope="row"
      className="sticky left-0 z-[1] bg-ground py-2.5 pr-3 text-left font-semibold whitespace-nowrap"
    >
      <span className="flex items-center gap-2.5">
        <span className="cond w-6 text-right text-lg leading-none text-muted">{row.rank}</span>
        <ClubSwatch club={club} />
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
          <span className="sticky left-0 bg-ground py-1 pr-2 text-xs font-semibold tracking-wide text-muted uppercase">
            {label}
          </span>
        </div>
      </td>
    </tr>
  );
}

/**
 * The ladder as a ruled table: rank and club (pinned when the table scrolls sideways on phones), then points and
 * percentage, the club's rating (points vs average), the rest of the actual record, and, when the season is
 * projected, the projection and each club's finish strip. A heavy rule marks the finals line (the Wildcard round
 * counts as finals); a dashed one the top 4.
 */
export function LadderTable({ ladder }: { ladder: Ladder }) {
  const projected = ladder.teams.some((t) => t.projection);
  const columns = projected ? 15 : 9;
  const carried = ladder.status === "pre-season";
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          {ladder.season} ladder{projected ? ", with the projected finish" : ""}
        </caption>
        <thead>
          <tr className="border-b">
            <th scope="col" className="sticky left-0 z-[1] bg-ground pb-2 text-left text-xs font-semibold tracking-wide text-muted uppercase">
              Club
            </th>
            <th scope="col" className={head}>Pts</th>
            <th scope="col" className={head}>%</th>
            <th
              scope="col"
              className={head}
              title={carried ? `Carried into ${ladder.season}: last season's rating, pulled part of the way back to average` : undefined}
            >
              <Link href="/ratings" className="underline-offset-2 hover:text-ink hover:underline">Rating</Link>
            </th>
            {projected ? (
              <>
                <th scope="col" className={head}>Finals</th>
                <th scope="col" className={head}>Top 4</th>
                <th scope="col" className={head}>1st</th>
                <th scope="col" className={head}><abbr title="Projected wins" className="no-underline">Proj W</abbr></th>
                <th scope="col" className={head}><abbr title="Projected percentage" className="no-underline">Proj %</abbr></th>
                <th scope="col" className={headLeft}>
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
            <th scope="col" className={head}>P</th>
            <th scope="col" className={head}>W</th>
            <th scope="col" className={head}>L</th>
            <th scope="col" className={head}>D</th>
            <th scope="col" className="w-full" aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {ladder.teams.map((row) => (
            <Rows key={row.team} row={row} ladder={ladder} projected={projected} columns={columns} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Rows({ row, ladder, projected, columns }: {
  row: LadderTeam; ladder: Ladder; projected: boolean; columns: number;
}) {
  const p = row.projection;
  const eloText = row.rating === null
    ? undefined
    : `${Math.round(row.rating)} Elo${ladder.status === "pre-season" ? `, carried into ${ladder.season}` : ""}`;
  return (
    <>
      <tr data-club={row.team} className="border-b">
        <ClubCell row={row} />
        <td className={`${num} cond text-lg`}>{row.points}</td>
        <td className={num}>{row.played === 0 ? "–" : row.percentage.toFixed(1)}</td>
        <td className={num} title={eloText}>
          {row.rating === null ? "–" : formatRating(row.rating, "points", ladder.points_per_elo)}
          {eloText ? <span className="sr-only">, {eloText}</span> : null}
        </td>
        {projected ? (
          <>
            <td className={`${num} cond text-lg`}>{p ? chance(p.finals) : "–"}</td>
            <td className={num}>{p ? chance(p.top4) : "–"}</td>
            <td className={num}>{p ? chance(p.first) : "–"}</td>
            <td className={num}>{p ? p.expected_wins.toFixed(1) : "–"}</td>
            <td className={num}>{p ? p.expected_percentage.toFixed(1) : "–"}</td>
            <td className="px-2 py-2.5">
              {p ? <FinishStrip positions={p.positions} finalsSpots={ladder.finals_spots} row={row.rank - 1} /> : null}
            </td>
          </>
        ) : null}
        <td className={`${num} text-muted`}>{row.played}</td>
        <td className={num}>{row.wins}</td>
        <td className={num}>{row.losses}</td>
        <td className={num}>{row.draws}</td>
        <td />
      </tr>
      {row.rank === 4 && ladder.finals_spots > 4 ? <Divider label="Top 4" columns={columns} heavy={false} /> : null}
      {row.rank === ladder.finals_spots ? <Divider label="Finals line" columns={columns} heavy /> : null}
    </>
  );
}
