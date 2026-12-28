import { Fragment } from "react";

import { ClubChip } from "@/components/fantasy-round-games";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import Link from "@/components/link";
import { cell, Evidence, head, Why } from "@/components/out-of-position-table";
import type { PositionGain, PositionUpdate } from "@/lib/api";
import { roundLabel } from "@/lib/fantasy";
import { callDetail, tally } from "@/lib/out-of-position";
import { team } from "@/lib/teams";
import { rankingsPlayerHref } from "@/lib/trends";

/** Phones: position chips sit side by side with tight gaps, and Our call is only as wide as its chip to make room. Three
 * chips may wrap below 390px, and pairs only below 360px. */
const CHIPS = "max-sm:pr-2 max-sm:[&_span:has(>span)]:gap-0.5 "
  + "max-[389px]:[&_span:has(>span:nth-child(3))]:flex-wrap max-[359px]:[&_span:has(>span)]:flex-wrap";
const PAD = "pr-2 sm:pr-3";

/** Strong and Possible as on the watch list; the rest are plain words, so the hits stand out. */
function Call({ gain }: { gain: PositionGain }) {
  if (gain.call === "strong" || gain.call === "possible") return <Evidence level={gain.call} />;
  if (gain.call === "earlier") return <span className="font-semibold">Earlier</span>;
  return <span className="text-muted">{gain.call === "missed" ? "Not flagged" : "Not counted"}</span>;
}

/** One AFL Fantasy position update: who gained a position, and what DPP watch said just before it. `shown` is the
 * update's players after the filters; the counts are always the whole update's. */
export function PositionUpdateTable({ season, update, shown }: { season: number; update: PositionUpdate; shown: PositionGain[] }) {
  const id = `update-${update.after_round}`;
  const { added, flagged, earlier } = tally(update.gained);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="cond text-xl leading-none">After {roundLabel(update.after_round)}</h2>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          {`${flagged} of ${added} flagged just before the update${earlier ? `, ${earlier} more earlier` : ""}. `}
          {`${update.not_given} other calls weren't given the position.`}
        </p>
      </div>
      {shown.length === 0 ? <p className="border-t border-rule pt-3 text-sm">No one matches these filters.</p> : (
        <table aria-labelledby={id} className="w-full max-w-[64rem] border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th scope="col" className={`${head} ${PAD} text-left sm:w-[12rem] lg:w-[19rem]`}>Player</th>
              <th scope="col" className={`${head} ${PAD} text-left sm:w-[7rem] lg:w-[9rem]`}>Old</th>
              <th scope="col" className={`${head} ${PAD} text-left sm:w-[11.5rem] lg:w-[13rem]`}>Updated</th>
              <th scope="col" className={`${head} w-[4.25rem] text-left sm:w-auto`}>Our call</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((g) => {
              const club = team(g.team);
              const detail = callDetail(g);
              const why = g.role ? <Why reason={g.reason} swap={g.swap} preseason={g.flagged_round === -1} /> : null;
              const rowCell = why ? `${cell} max-md:border-b-0 max-md:pb-0` : cell;
              return (
                <Fragment key={`${g.player_id}-${g.position}`}>
                  <tr data-player={g.player_id}>
                    <th scope="row" className={`${rowCell} ${PAD} text-left font-semibold`}>
                      <Link href={rankingsPlayerHref(season, update.after_round, g.player_id)} className="hover:underline">{g.name}</Link>
                      <span className="mt-1 flex items-center gap-1.5">
                        <ClubChip club={club} colour={club.colour} />
                        <span className="sr-only">{club.name}</span>
                      </span>
                    </th>
                    <td className={`${rowCell} ${CHIPS} sm:pr-3`}>
                      {g.before.length ? <FantasyPositionTags positions={g.before} /> : <span className="text-muted">None</span>}
                    </td>
                    <td className={`${rowCell} ${CHIPS} sm:pr-3`}>
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                        <FantasyPositionTags positions={g.after} />
                        <span className="text-xs font-semibold">{g.after.length > 2 ? "TPP" : "DPP"}</span>
                      </div>
                      {g.position ? (
                        <span className="mt-1 block text-xs leading-[1.125rem] text-muted">Added {g.position}</span>
                      ) : null}
                    </td>
                    <td className={rowCell}>
                      <Call gain={g} />
                      {detail ? <span className="mt-1 block text-xs leading-[1.125rem] text-muted">{detail}</span> : null}
                      {why ? <span className="max-md:hidden">{why}</span> : null}
                    </td>
                  </tr>
                  {/* Below 768px Our call is too narrow for the reason, so it runs the row's full width beneath. */}
                  {why ? <tr className="md:hidden"><td colSpan={4} className="border-b border-rule pb-2.5">{why}</td></tr> : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
