"use client";

import { Fragment, useState } from "react";

import { ClubChip } from "@/components/club-swatch";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { ChevronIcon } from "@/components/icons";
import type { ByeBoard, ByeClub, ByePlayer } from "@/lib/api";
import { BYE_POSITIONS, byeCounts, dateSpan, heaviest } from "@/lib/byes";
import { team } from "@/lib/teams";

const label = "border-b border-rule pb-2 align-bottom text-xs font-semibold text-muted";
const cell = "border-b border-rule py-2 align-middle";
const PAD = "pl-1 min-[360px]:pl-2 sm:pl-5";

/** Players off, best first: rank, club, name, positions and projected average. */
export function ByePlayers({ players }: { players: ByePlayer[] }) {
  if (!players.length) return <p className="py-3 text-sm text-muted">None of the top players are off.</p>;
  return (
    // w-0 min-w-full: as wide as the table, never stretching it for a long name.
    <ul className="grid w-0 min-w-full grid-cols-1 gap-x-8 py-2 text-sm sm:grid-cols-2">
      {players.map((p) => (
        <li key={p.player_id} className="flex min-h-8 items-center gap-2">
          <span className="w-7 shrink-0 text-right text-muted tabular-nums">{p.rank}</span>
          <ClubChip club={team(p.team)} />
          <span className="min-w-0 truncate font-semibold">{p.name}</span>
          <FantasyPositionTags positions={p.positions} />
          <span className="ml-auto pl-2 tabular-nums">{p.avg === null ? "—" : p.avg.toFixed(1)}</span>
        </li>
      ))}
    </ul>
  );
}

/** One row per bye round: the clubs off and how many of the top players go with them; a row opens their names. */
export function ByeRoundsTable({ board }: { board: ByeBoard }) {
  const [open, setOpen] = useState<number | null>(null);
  const most = heaviest(board.rounds);
  return (
    <table className="w-full border-separate border-spacing-0 text-sm">
      <caption className="sr-only">{`Byes by round, ${board.season}`}</caption>
      <thead>
        <tr>
          <th scope="col" className={`${label} text-left`}>Round</th>
          <th scope="col" className={`${label} ${PAD} text-left`}>Clubs off</th>
          <th scope="col" className={`${label} ${PAD} text-right`}>{`Top ${board.top} off`}</th>
          {BYE_POSITIONS.map((p) => (
            <th key={p} scope="col" className={`${label} ${PAD}`}>
              <span className="flex justify-end"><FantasyPositionTags positions={[p]} /></span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {board.rounds.map((r) => {
          const shown = open === r.round;
          const id = `bye-${r.round}`;
          return (
            <Fragment key={r.round}>
              {/* The whole row toggles; the button is its keyboard and screen reader handle (its click bubbles here). */}
              <tr data-round={r.round} onClick={() => setOpen(shown ? null : r.round)} className="group cursor-pointer">
                <th scope="row" className={`${cell} text-left font-semibold`}>
                  <button type="button" aria-expanded={shown} aria-controls={shown ? id : undefined}
                          className="flex min-h-10 items-center gap-2 text-left whitespace-nowrap focus-visible:outline-2 focus-visible:outline-focus">
                    <ChevronIcon className={`size-3 shrink-0 text-muted transition-transform duration-150 ${shown ? "" : "-rotate-90"}`} />
                    <span className="flex flex-col">
                      <span className="group-hover:underline">
                        <span className="max-sm:sr-only">Round </span>
                        <span className="sm:hidden" aria-hidden="true">R</span>{r.round}
                      </span>
                      <span className="text-xs font-normal text-muted max-sm:hidden">
                        {dateSpan(r.first_date, r.last_date)}
                      </span>
                    </span>
                  </button>
                </th>
                <td className={`${cell} ${PAD}`}>
                  <ul className="flex flex-wrap gap-1 sm:gap-1.5">
                    {r.clubs.map((c) => (
                      <li key={c} className="flex"><ClubChip club={team(c)} title={team(c).name} /><span className="sr-only">{team(c).name}</span></li>
                    ))}
                  </ul>
                </td>
                {byeCounts(r.players).map((n, i) => (
                  <td key={i} className={`${cell} ${PAD} text-right tabular-nums ${
                    n > 0 && n === most[i] ? "font-bold" : "text-muted"}`}>{n}</td>
                ))}
              </tr>
              {shown ? (
                <tr id={id}>
                  <td colSpan={7} className="border-b border-rule bg-surface px-2 sm:px-4">
                    {/* No room for the dates beside the round on phones. */}
                    <p className="pt-2 text-xs text-muted sm:hidden">{dateSpan(r.first_date, r.last_date)}</p>
                    <ByePlayers players={r.players} />
                  </td>
                </tr>
              ) : null}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

/** Every club A-Z by the name shown, with its bye round or rounds. */
export function ByeClubsTable({ clubs, season }: { clubs: ByeClub[]; season: number }) {
  const rows = [...clubs].sort((a, b) => team(a.team).name.localeCompare(team(b.team).name));
  return (
    <table className="w-full border-separate border-spacing-0 text-sm">
      <caption className="sr-only">{`Byes by club, ${season}`}</caption>
      <thead>
        <tr>
          <th scope="col" className={`${label} text-left`}>Club</th>
          <th scope="col" className={`${label} text-right`}>Bye</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.team}>
            <th scope="row" className="border-b border-rule py-1.5 text-left font-semibold">
              <span className="flex items-center gap-2"><ClubChip club={team(c.team)} />{team(c.team).name}</span>
            </th>
            <td className="border-b border-rule py-1.5 text-right tabular-nums">
              {c.byes.length ? c.byes.map((r) => `R${r}`).join(", ") : "None"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
