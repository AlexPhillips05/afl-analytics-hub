import { Fragment } from "react";

import { FantasyPanelRow, FantasyPanels } from "@/components/fantasy-panel-slot";
import { FantasyPlayerPanel, type PanelDetail } from "@/components/fantasy-player-panel";
import { FantasyPlayerToggle } from "@/components/fantasy-player-toggle";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { ClubChip, NOT_NAMED, RangeMark } from "@/components/fantasy-round-games";
import { Notice } from "@/components/notice";
import { PIN_EDGE } from "@/components/pin-edge";
import { TopScrollbar } from "@/components/top-scrollbar";
import type { FantasyRound, InjuryNote, Source } from "@/lib/api";
import { InjuryKeyItem, InjuryTag } from "@/components/fantasy-injury-tag";
import { WetKeyItem, WetMark } from "@/components/wet-tag";
import { applyWet, wetScoreTitle, wetTag } from "@/lib/weather";
import {
  groupRound, matchesSearch, PHONE_NAME_BUDGET, roundLabel, roundList, roundScale, shortName, type FantasyParams,
} from "@/lib/fantasy";
import { team } from "@/lib/teams";

const COLUMNS = 6;
const ruled = "border-b border-rule";
const headBase = "pb-2 align-bottom text-xs font-semibold tracking-wide uppercase whitespace-nowrap text-muted";
const RANGE_WIDTH = "w-[6.875rem] min-w-[6.875rem] sm:w-36 sm:min-w-36 lg:w-80 lg:min-w-80";
const tag = "px-1 text-xs leading-4";
const OPEN_ROW = "[&>*]:bg-[color-mix(in_srgb,var(--ink)_8%,var(--ground))]";

type Props = {
  data: FantasyRound; roundName?: string; params: FantasyParams; season: number; panelRound: number; source: Source;
  detail?: PanelDetail;
  /** Players on the injury list in force, from the board. */
  injuries?: Map<string, InjuryNote>;
  /** Each player's AFL Fantasy positions from the board. */
  positions?: Map<string, string[]>;
};

/**
 * This round's players as one ranked list, as the Season board reads: highest expected score first, each with his
 * club, AFL Fantasy positions, status tag, opponent, expected score and its 10–90% Outcome Range on the round's scale.
 * The position filter and search narrow it; ranks stay overall. The arrow opens his panel under his row.
 */
export function FantasyRoundList({ data: raw, roundName, params, ...props }: Props) {
  // Wet games show the wet-adjusted figures (lib/weather.ts): ranks, order and the shared scale follow them.
  const data = { ...raw, games: raw.games.map(applyWet) };
  const name = roundName ?? roundLabel(data.round);
  const groups = groupRound(data).filter((g) => g.home.length + g.away.length > 0);
  if (groups.length === 0) {
    return (
      <Notice title={`No next-game projections for ${name}`}>
        There are no player projections for this round&apos;s games. Try another round.
      </Notice>
    );
  }
  const rows = roundList(groups);
  const scale = roundScale(data.games);
  const positionsOf = (id: string | null) => (id && props.positions?.get(id)) || [];
  const visible = (r: (typeof rows)[number]) =>
    (params.position === "ALL" || positionsOf(r.estimate.player_id).includes(params.position))
    && (!params.q || matchesSearch(r.estimate.name ?? "", params.q));
  const shown = rows.filter(visible).length;
  const filtered = params.position !== "ALL" || Boolean(params.q);
  const mid = (scale.min + scale.max) / 2;
  const unnamed = groups.every((g) => g.notNamed);

  return (
    <section aria-labelledby="round-list-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="round-list-heading" className="cond text-2xl leading-none">{name} players</h2>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          Expected AFL Fantasy score in fluoro, 10–90% Outcome Range boxed, on one scale from {scale.min} to {scale.max}.
        </p>
        {unnamed ? <p className="text-sm leading-6 text-muted">{NOT_NAMED}</p> : null}
        {rows.some((r) => r.estimate.player_id && props.injuries?.has(r.estimate.player_id)) ? (
          <p className="mt-1"><InjuryKeyItem /></p>
        ) : null}
        {data.fixtures.some((f) => wetTag(f.weather) && rows.some((r) => r.fixture.fixture_id === f.fixture_id)) ? (
          <p className="mt-1"><WetKeyItem /></p>
        ) : null}
      </div>
      <FantasyPanels player={params.player}>
        <TopScrollbar edge="-mx-4 sm:mx-0"
                      className="@container relative -mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <caption className="sr-only">
              {name}: {rows.length} players ranked by expected AFL Fantasy score, with their positions, opponent and
              10–90% Outcome Range.
            </caption>
            <thead>
              <tr>
                <th scope="col" className={`${ruled} ${headBase} sticky left-0 z-[2] bg-ground pl-[5.25rem] text-left ${PIN_EDGE}`}>
                  Player
                </th>
                {/* Pos follows the player at every width, as on the Season board (position matters most in fantasy). */}
                <th scope="col" className={`${ruled} ${headBase} px-2 text-left`}>Pos</th>
                <th scope="col" className={`${ruled} ${headBase} px-2 text-right sm:pl-3`}>Exp</th>
                <th scope="col" className={`${ruled} ${headBase} px-2 text-left sm:px-3 ${RANGE_WIDTH}`}>
                  <span className="block whitespace-normal">10–90% Outcome Range</span>
                  <span aria-hidden="true" className="relative mt-1 block h-4 font-normal tracking-normal normal-case">
                    <span className="absolute left-0">{scale.min}</span>
                    <span className="absolute left-1/2 -translate-x-1/2">{mid}</span>
                    <span className="absolute right-0">{scale.max}</span>
                  </span>
                </th>
                <th scope="col" className={`${ruled} ${headBase} pr-0 pl-2 text-left`}>Opp</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                if (!visible(r)) return null;
                const e = r.estimate;
                const id = e.player_id;
                const playerName = e.name ?? "Unnamed player";
                const short = shortName(playerName);
                const open = id !== null && id === params.player;
                const home = team(r.fixture.home);
                const away = team(r.fixture.away);
                const [club, opponent] = r.side === "home" ? [home, away] : [away, home];
                // Each club's own colour: clash colours are for the By game fields, where two clubs meet.
                const positions = positionsOf(id);
                // His AFL Fantasy positions, then his team-sheet tag (INT, Emergency, Expected).
                const tags = (
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    {positions.length ? <FantasyPositionTags positions={positions} /> : null}
                    {r.status ? (
                      <span className={`${tag} font-semibold text-muted ring-1 ring-muted ring-inset`}>{r.status}</span>
                    ) : null}
                  </span>
                );
                return (
                  <Fragment key={id ?? `${e.fixture_id}-${playerName}-${i}`}>
                    <tr data-player={playerName} aria-current={open ? "true" : undefined}
                        className={open ? OPEN_ROW : undefined}>
                      <th scope="row"
                          className={`${ruled} sticky left-0 z-[2] h-[2.125rem] bg-ground py-1 pr-2 pl-0 text-left
                            font-normal sm:pr-3 ${PIN_EDGE}`}>
                        <span className="flex w-[11rem] items-center gap-1.5 sm:w-[13rem] sm:gap-2 lg:w-auto
                          lg:min-w-[15rem]">
                          <span className="cond w-6 shrink-0 text-right text-lg leading-none text-muted sm:w-7">
                            {i + 1}
                          </span>
                          <ClubChip club={club} colour={club.colour} />
                          <span title={playerName}
                                className="min-w-0 grow text-sm leading-[1.125rem] font-semibold break-words">
                            {short === playerName ? playerName : (
                              <>
                                <span aria-hidden="true" className={`sm:hidden ${
                                  short.length > PHONE_NAME_BUDGET ? "text-[0.8125rem]" : ""}`}>{short}</span>
                                <span aria-hidden="true" className="hidden sm:inline">{playerName}</span>
                                <span className="sr-only">{playerName}</span>
                              </>
                            )}
                            <span className="sr-only"> ({club.name})</span>
                            {id && props.injuries?.get(id) ? <InjuryTag note={props.injuries.get(id)!} /> : null}
                          </span>
                          {id ? (
                            <FantasyPlayerToggle playerId={id} name={playerName} params={params} open={open}
                                                 className="-mr-2 sm:mr-0" />
                          ) : <span aria-hidden="true" className="w-6 shrink-0 sm:w-7" />}
                        </span>
                      </th>
                      <td className={`${ruled} px-2 py-1`}>{tags}</td>
                      <td className={`${ruled} px-2 py-1 text-right sm:pl-3`}>
                        <span className="cond text-lg leading-none" title={wetScoreTitle(e)}>
                          <span className="sr-only">{e.unadjusted ? "Wet-adjusted expected score " : "Expected score "}</span>
                          {Math.round(e.expected_score)}
                        </span>
                      </td>
                      <td className={`${ruled} px-2 py-1 sm:px-3 ${RANGE_WIDTH}`}>
                        <RangeMark estimate={e} scale={scale} width="w-full" />
                      </td>
                      <td className={`${ruled} py-1 pr-0 pl-2`}>
                        <span className="flex items-center gap-1.5 text-xs text-muted">
                          {/* "vs" at home, "@" away, in one fixed slot so the chips line up. */}
                          <span aria-hidden="true" className="w-4 shrink-0 text-center">
                            {r.side === "home" ? "vs" : "@"}
                          </span>
                          <ClubChip club={opponent} colour={opponent.colour} />
                          <span className="sr-only">{r.side === "home" ? "vs" : "at"} {opponent.name}</span>
                          <WetMark weather={r.fixture.weather} />
                        </span>
                      </td>
                    </tr>
                    {id ? (
                      <FantasyPanelRow playerId={id} name={playerName} columns={COLUMNS}>
                        {open ? (
                          <FantasyPlayerPanel
                            row={{ player_id: id, name: e.name ?? "", team: r.fixture[r.side] }}
                            detail={props.detail ?? "error"} params={params} season={props.season}
                            round={props.panelRound} source={props.source}
                            game={{ title: name, estimate: { ...(e.unadjusted ?? e), start_time: r.fixture.start_time,
                              home: r.side === "home",
                              opponent: r.fixture[r.side === "home" ? "away" : "home"] } }} />
                        ) : null}
                      </FantasyPanelRow>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </TopScrollbar>
      </FantasyPanels>
      {filtered ? (
        <p role="status" className="text-sm text-muted">
          {shown === 0 ? "No players in this round match" : `${shown} of ${rows.length} players shown`}
        </p>
      ) : null}
    </section>
  );
}
