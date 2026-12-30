import { ByePlayers } from "@/components/byes-table";
import { ClubChip } from "@/components/club-swatch";
import { ChevronIcon } from "@/components/icons";
import type { FantasyPlayerRow } from "@/lib/api";
import { ON_BYE_TOP, playersOff } from "@/lib/byes";
import { type FantasyPosition, roundLabel } from "@/lib/fantasy";
import { team } from "@/lib/teams";

/** This round's clubs with a bye, under a heading that opens to their best players. Nothing in a round without byes. */
export function OnABye({ round, clubs, players, position }: {
  round: number; clubs: string[];
  /** The board's players, already filtered by position. */
  players: FantasyPlayerRow[]; position: FantasyPosition;
}) {
  if (clubs.length === 0) return null;
  const off = playersOff(players, clubs);
  const who = position === "ALL" ? "players" : `${position} players`;
  return (
    <details key={`${round}-${position}`} className="group border-b border-rule">
      <summary className="flex min-h-10 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1.5 py-1.5 hover:[&>h2]:underline
        focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
        <ChevronIcon className="size-3 shrink-0 -rotate-90 text-muted transition-transform duration-150 group-open:rotate-0" />
        <h2 className="text-sm font-semibold">On a bye in {roundLabel(round)}</h2>
        <span className="relative flex flex-wrap gap-1.5">
          {clubs.map((c) => (
            <span key={c} className="flex"><ClubChip club={team(c)} title={team(c).name} /><span className="sr-only">{team(c).name}</span></span>
          ))}
        </span>
      </summary>
      <div className="bg-surface px-2 sm:px-4">
        <p className="pt-2 text-xs text-muted">
          {off.length < ON_BYE_TOP ? `The ${who} off` : `The top ${ON_BYE_TOP} ${who} off`}, by projected season average
        </p>
        <ByePlayers players={off} />
      </div>
    </details>
  );
}
