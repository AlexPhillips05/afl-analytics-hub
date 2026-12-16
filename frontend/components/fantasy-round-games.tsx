import Link from "next/link";
import type { CSSProperties } from "react";

import { FantasyPlayerPanel, type PanelDetail, panelId } from "@/components/fantasy-player-panel";
import { GameTime } from "@/components/game-time";
import { Notice } from "@/components/notice";
import { TeamFields } from "@/components/team-fields";
import type { FantasyEstimate, FantasyRound, Source } from "@/lib/api";
import { isPale, readableTextOn } from "@/lib/color";
import {
  fantasyHref, groupRound, roundGrid, roundLabel, roundScale, statusTag, type FantasyParams, type RoundGroup,
  type Scale,
} from "@/lib/fantasy";
import { fieldColours, team, type Team, venueName } from "@/lib/teams";

const NOT_NAMED = "Teams not named yet: projecting each club's recent players";

function ClubChip({ club, colour }: { club: Team; colour: string }) {
  return (
    <span
      aria-hidden="true"
      className="cond inline-flex h-5 w-9 shrink-0 items-center justify-center text-xs leading-none"
      style={{
        background: colour,
        color: readableTextOn(colour),
        boxShadow: `inset 0 0 0 1px ${isPale(colour) ? "var(--field-edge-pale)" : "var(--field-edge)"}`,
      }}
    >
      {club.code}
    </span>
  );
}

const rangeLabel = (e: FantasyEstimate) =>
  `Expected ${Math.round(e.expected_score)}, 10–90% range ${Math.round(e.p10)} to ${Math.round(e.p90)}`;

/** The next-game range on the round's shared scale: the 10–90% band outlined, the expected score a fluoro tick. */
function RangeMark({ estimate, scale }: { estimate: FantasyEstimate; scale: Scale }) {
  const pct = (v: number) => Math.min(100, Math.max(0, ((v - scale.min) / (scale.max - scale.min)) * 100));
  const low = pct(estimate.p10);
  const high = pct(estimate.p90);
  const label = rangeLabel(estimate);
  return (
    <span role="img" aria-label={label} title={label} className={`relative block h-5 ${COL.range}`}>
      <span className="absolute inset-x-0 top-[9px] h-0.5 bg-rule" />
      <span className="absolute top-[5px] h-2.5 border-[1.5px] border-ink"
            style={{ left: `${low}%`, width: `max(${high - low}%, 3px)` }} />
      <span className="marker-edge absolute top-[3px] -ml-[3px] h-3.5 w-1.5 bg-marker"
            style={{ left: `${pct(estimate.expected_score)}%` }} />
    </span>
  );
}

// Each row's number columns, shared with the column heads.
const COL = { score: "w-10 shrink-0 text-right", range: "w-20 shrink-0 sm:w-24 lg:w-36" };

/** Grid placement: `narrow` on phones (one column), `wide` from 640px (two columns). */
const place = (slot: { narrow: number; wide: number }): CSSProperties =>
  ({ "--r": slot.narrow, "--rw": slot.wide }) as CSSProperties;
const rowClass = "row-start-(--r) sm:row-start-(--rw)";

const tag = "px-1 text-xs leading-4";

/** The open player's row: an 8% ink tint reaching 8px either side, so its content stays in line with the other rows
 * (as the Rankings board's open row). */
const OPEN_ROW = "relative -mx-2 px-2 bg-[color-mix(in_srgb,var(--ink)_8%,var(--ground))]";

function PlayerRow({ estimate, club, colour, params, open, status, scale }: {
  estimate: FantasyEstimate; club: Team; colour: string; params: FantasyParams; open: boolean;
  status: string | null; scale: Scale;
}) {
  const id = estimate.player_id;
  const name = estimate.name ?? "Unnamed player";
  return (
    <span className={`flex min-h-[2.125rem] items-center gap-2 border-t border-rule py-1 ${open ? OPEN_ROW : ""}`}>
      <ClubChip club={club} colour={colour} />
      <span className="ml-1 flex min-w-0 grow flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {id ? (
          <Link
            // The open player's name closes his panel.
            href={fantasyHref(params, { player: open ? undefined : id })}
            scroll={false}
            data-player-link={id}
            aria-expanded={open}
            aria-controls={open ? panelId(id) : undefined}
            className="text-sm leading-[1.125rem] font-semibold underline-offset-[0.2em] hover:underline
              focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {name}
            <span className="sr-only"> ({club.name})</span>
          </Link>
        ) : (
          <span className="text-sm leading-[1.125rem] font-semibold">{name}</span>
        )}
        {estimate.position ? (
          <span className={`cond ${tag} tracking-wide ring-1 ring-ink ring-inset`}>{estimate.position}</span>
        ) : null}
        {status ? (
          <span className={`${tag} font-semibold text-muted ring-1 ring-muted ring-inset`}>{status}</span>
        ) : null}
      </span>
      <span className={`cond ${COL.score} text-lg leading-none`}>
        <span className="sr-only">Expected score </span>
        {Math.round(estimate.expected_score)}
      </span>
      <RangeMark estimate={estimate} scale={scale} />
    </span>
  );
}

function ColumnHead({ club, slot, side }: { club: Team; slot: { narrow: number; wide: number }; side: string }) {
  return (
    <div style={place(slot)}
         className={`${rowClass} ${side} flex items-end gap-2 pt-3 pb-1.5 text-xs leading-4 font-semibold text-muted
           sm:pt-0`}>
      <span className="grow text-sm leading-5 text-ink">{club.name}</span>
      <span aria-hidden="true" className={COL.score}>Exp</span>
      <span aria-hidden="true" className={COL.range}>10–90%</span>
    </div>
  );
}

type Props = {
  params: FantasyParams; season: number; panelRound: number; source: Source; detail?: PanelDetail;
  afStatus?: Map<string, string | null>;
};
type BlockProps = Props & { group: RoundGroup; row: number; scale: Scale; roundName: string };

function GameBlock({ group, row, scale, roundName, ...props }: BlockProps) {
  const { fixture, home: homeRows, away: awayRows, notNamed } = group;
  const unnamed = { home: group.homeNotNamed, away: group.awayNotNamed };
  const { params } = props;
  const home = team(fixture.home);
  const away = team(fixture.away);
  const colours = fieldColours(home, away);
  const openHome = homeRows.findIndex((e) => e.player_id !== null && e.player_id === params.player);
  const openAway = awayRows.findIndex((e) => e.player_id !== null && e.player_id === params.player);
  const open = openHome >= 0 ? { side: "home" as const, index: openHome }
    : openAway >= 0 ? { side: "away" as const, index: openAway } : null;
  const grid = roundGrid(homeRows.length, awayRows.length, open);
  const venue = venueName(fixture.venue);

  const column = (side: "home" | "away") => {
    const rows = side === "home" ? homeRows : awayRows;
    const club = side === "home" ? home : away;
    const colStart = side === "home" ? "sm:col-start-1" : "sm:col-start-2";
    const other = side === "home" ? "away" : "home";
    return (
      <>
        <ColumnHead club={club} slot={grid.heads[side]} side={colStart} />
        <ol aria-label={`${club.name} players`} className="contents">
          {rows.map((e, i) => {
            const isOpen = open !== null && open.side === side && open.index === i;
            return (
              <li key={e.player_id ?? `${e.name}-${i}`} data-player={e.name ?? undefined}
                  aria-current={isOpen ? "true" : undefined} className="contents">
                <span style={place(grid[side][i])} className={`${rowClass} ${colStart} block min-w-0`}>
                  <PlayerRow estimate={e} club={club} colour={colours[side]} params={params} open={isOpen}
                             status={statusTag(e.status, unnamed[side], unnamed[other])} scale={scale} />
                </span>
                {isOpen && grid.panel && e.player_id ? (
                  <div style={place(grid.panel)} data-panel={e.player_id}
                       className={`${rowClass} col-span-full border-t border-rule`}>
                    <FantasyPlayerPanel
                      row={{ player_id: e.player_id, name: e.name ?? "", team: fixture[side],
                        af_status: props.afStatus?.get(e.player_id) ?? null }}
                      detail={props.detail ?? "error"} params={params} season={props.season}
                      round={props.panelRound} source={props.source}
                      // This round's estimate is the working: the game's time and opponent come from the fixture.
                      game={{ title: roundName, estimate: { ...e, start_time: fixture.start_time,
                        opponent: fixture[other] } }} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      </>
    );
  };

  return (
    <article aria-label={`${home.name} v ${away.name}`} className="flex flex-col gap-4 border-t pt-4 pb-10">
      <p className="flex flex-wrap items-baseline gap-x-3 text-[0.8125rem] leading-5 font-semibold">
        <GameTime iso={fixture.start_time} confirmed />
        {venue ? <span className="font-normal text-muted">{venue}</span> : null}
      </p>
      {fixture.home_win_prob !== null ? (
        <TeamFields home={home} away={away} homeWinProb={fixture.home_win_prob} row={row} />
      ) : (
        <p className="flex items-center gap-2 text-sm leading-6 font-semibold">
          <ClubChip club={home} colour={colours.home} />
          <span>{home.name}</span>
          <span className="font-normal text-muted">v</span>
          <span>{away.name}</span>
          <ClubChip club={away} colour={colours.away} />
        </p>
      )}
      {notNamed ? <p className="text-sm leading-6 text-muted">{NOT_NAMED}</p> : null}
      <div className="grid grid-cols-1 gap-x-10 sm:grid-cols-2">
        {column("home")}
        {column("away")}
      </div>
    </article>
  );
}

/**
 * This round's games: each fixture's tip as the club fields, then both clubs' projected players by expected score,
 * each with his next-game range on one scale for the round. A name opens his panel under his row.
 */
export function FantasyRoundGames({ data, roundName, ...props }: Props & { data: FantasyRound; roundName?: string }) {
  const name = roundName ?? roundLabel(data.round);
  const groups = groupRound(data).filter((g) => g.home.length + g.away.length > 0);
  if (groups.length === 0) {
    return (
      <Notice title={`No next-game projections for ${name}`}>
        There are no player projections for this round&apos;s games. Try another round.
      </Notice>
    );
  }
  const scale = roundScale(data.games);
  return (
    <section aria-labelledby="round-games-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="round-games-heading" className="cond text-2xl leading-none">{name} games</h2>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          Each player&apos;s expected AFL Fantasy score for the game in fluoro, his 10–90% range boxed, on one scale
          from {scale.min} to {scale.max}.
        </p>
      </div>
      {groups.map((g, i) => <GameBlock key={g.fixture.fixture_id} group={g} row={i} scale={scale} roundName={name}
                                         {...props} />)}
    </section>
  );
}
