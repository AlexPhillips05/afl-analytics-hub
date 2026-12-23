"use client";

import { useRouter } from "next/navigation";

import { Select } from "@/components/round-picker";
import { ladderHref, roundOption, type LadderSort, type LadderSortKey } from "@/lib/ladder";

/** The final ladder in the picker: no stored projection, so choosing it drops `round` from the URL. */
export const FINAL = -2;

/** The ladder as it stood after each stored round, as a select at every width (the rounds aren't the table's
 *  columns, unlike the Brownlow sheet's). Keeps the sort. A complete season (`finalRound` set) ends with its last
 *  round: the final ladder (`round` FINAL). */
export function LadderRoundPicker({ season, round, rounds, finalRound: last = null, sort, defaultKey }: {
  season: number; round: number; rounds: number[]; finalRound?: number | null; sort: LadderSort; defaultKey: LadderSortKey;
}) {
  const router = useRouter();
  // A round that already has its own stored projection keeps that entry: never two entries for one round.
  const finalRound = last !== null && rounds.includes(last) ? null : last;
  const href = (r: number) => ladderHref({ season, round: r === FINAL ? undefined : r,
                                           sort: sort.isDefault ? null : sort, defaultKey });
  const options = [...rounds.map((r) => ({ r, label: roundOption(r) })),
                   ...(finalRound === null ? [] : [{ r: FINAL, label: `${roundOption(finalRound)} (final ladder)` }])];
  const listed = options.some((o) => o.r === round);
  return (
    <div className="w-full sm:w-[14rem]">
      <Select label="After round" value={round} onChange={(v) => router.push(href(Number(v)), { scroll: false })}>
        {listed ? null : <option value={round} disabled>Choose a round</option>}
        {options.map(({ r, label }) => <option key={r} value={r}>{label}</option>)}
      </Select>
    </div>
  );
}
