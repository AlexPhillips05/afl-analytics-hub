import { Fragment } from "react";

import { FantasyPanelRow, FantasyPanels } from "@/components/fantasy-panel-slot";
import { FantasyPlayerPanel, type PanelDetail } from "@/components/fantasy-player-panel";
import { FantasyPlayerToggle } from "@/components/fantasy-player-toggle";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { ClubChip } from "@/components/club-swatch";
import { NOT_NAMED, RangeMark } from "@/components/fantasy-round-games";
import { Notice } from "@/components/notice";
import { PIN_EDGE } from "@/components/pin-edge";
import { TopScrollbar } from "@/components/top-scrollbar";
import type { FantasyForm, FantasyRound, InjuryNote, Source } from "@/lib/api";
import Link from "@/components/link";
import { InjuryKeyItem, InjuryTag } from "@/components/fantasy-injury-tag";
import { WetKeyItem, WetMark } from "@/components/wet-tag";
import { band, DVP_FILL, signed } from "@/lib/dvp";
import { applyWet, wetScoreTitle, wetTag } from "@/lib/weather";
import {
  groupRound, matchesSearch, PHONE_NAME_BUDGET, roundLabel, roundList, roundScale, shortName, type FantasyParams,
} from "@/lib/fantasy";
import { team } from "@/lib/teams";

const COLUMNS = 12;
/** Rounds before a season's DvP says as much about the rest of it as last season's did (2021–2026). */
const DVP_SETTLED = 5;
const ruled = "border-b border-rule";
const headBase = "pb-2 align-bottom text-xs font-semibold tracking-wide uppercase whitespace-nowrap text-muted";
const RANGE_WIDTH = "w-[6.875rem] min-w-[6.875rem] sm:w-36 sm:min-w-36 wide:w-44 wide:min-w-44";
const tag = "px-1 text-xs leading-4";
const OPEN_ROW = "[&>*]:bg-[color-mix(in_srgb,var(--ink)_8%,var(--ground))]";

const NONE = <><span aria-hidden="true" className="text-muted">–</span><span className="sr-only">No games</span></>;
const average = (scores: number[]) => scores.reduce((a, b) => a + b, 0) / scores.length;
const scoresOf = (games: [number, number][] | undefined) => (games ?? []).map(([, score]) => score);
const seasons = (games: [number, number][] | undefined) => (games ?? []).map(([season, score]) => `${score} (${season})`).join(", ") || undefined;
const last = (n: number) => ({
  scores: (f: Form) => (f?.last ?? []).slice(0, n), detail: (f: Form) => (f?.last ?? []).slice(0, n).join(", ") || undefined,
});
type Form = FantasyForm | null | undefined;
/** What he has scored: averages of fewer games when he hasn't played that many. The cell's title lists the scores. */
const FORM: { head: string; title: string; scores: (f: Form) => number[]; detail: (f: Form) => string | undefined }[] = [
  { head: "L5", title: "Average of his last 5 games", ...last(5) },
  { head: "L3", title: "Average of his last 3 games", ...last(3) },
  { head: "L1", title: "His last game", ...last(1) },
  { head: "L3 v Opp", title: "Average of his last 3 games against this opponent", scores: (f) => scoresOf(f?.opponent), detail: (f) => seasons(f?.opponent) },
  { head: "L3 Venue", title: "Average of his last 3 games at this ground", scores: (f) => scoresOf(f?.venue), detail: (f) => seasons(f?.venue) },
];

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
 * club, AFL Fantasy positions, status tag, projected score (on screen without scrolling on phones), opponent, his
 * position's match-up (DvP, as the Fantasy data page's), what he has scored: this season (last season's before it
 * starts), his last 5, 3 and 1 games, and his last 3 against this opponent and at this ground; then the 10–90% Outcome
 * Range on the round's scale.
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
  // His average this season; before anyone has played, last season's (one season for the whole column).
  const started = rows.some((r) => r.estimate.form?.this_season);
  const averageSeason = started ? data.season : data.season - 1;
  const dvpRounds = data.dvp_rounds;
  const unnamed = groups.every((g) => g.notNamed);

  return (
    <section aria-labelledby="round-list-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="round-list-heading" className="cond text-2xl leading-none">{name} players</h2>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          Projected AFL Fantasy score in fluoro, 10–90% Outcome Range boxed, on one scale from {scale.min} to {scale.max}.
          DvP is how many points above or below their usual scores players in his position have scored against this
          opponent{data.dvp_season ? ` in ${data.dvp_season}` : ""} (<Link href="/fantasy/data?stat=dvp"
          className="font-semibold text-ink underline underline-offset-2">Defence v position</Link>). L5, L3 and L1 are his
          average over his last 5, 3 and 1 home-and-away games.
        </p>
        {dvpRounds && dvpRounds < DVP_SETTLED ? (
          <p className="max-w-[72ch] text-sm leading-6 text-muted">
            <strong className="font-semibold text-ink">DvP is noisy until {DVP_SETTLED} rounds have been played</strong>{" "}
            ({dvpRounds} so far): it rests on only a few scores against each club.
          </p>
        ) : null}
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
              {name}: {rows.length} players ranked by projected AFL Fantasy score, with their positions, opponent,
              match-up, recent scores and 10–90% Outcome Range.
            </caption>
            <thead>
              <tr>
                <th scope="col" className={`${ruled} ${headBase} sticky left-0 z-[2] w-px bg-ground pl-[5.25rem] text-left ${PIN_EDGE}`}>
                  Player
                </th>
                {/* Pos follows the player at every width, as on the Season board (position matters most in fantasy). */}
                <th scope="col" className={`${ruled} ${headBase} w-px px-2 text-left`}>Pos</th>
                <th scope="col" className={`${ruled} ${headBase} w-px px-2 text-right sm:pl-3`}>Proj</th>
                <th scope="col" className={`${ruled} ${headBase} w-px px-2 text-left`}>Opp</th>
                <th scope="col" title={`Defence v position${data.dvp_season ? `, ${data.dvp_season}` : ""}: points above or below their usual scores that players in his position score against this opponent`}
                    className={`${ruled} ${headBase} w-px px-2 text-right`}>
                  <span className="normal-case">DvP</span>
                </th>
                <th scope="col" title={`His average in ${averageSeason}`} className={`${ruled} ${headBase} px-2 text-right lg:px-3`}>
                  {averageSeason} avg
                </th>
                {FORM.map((c) => (
                  <th key={c.head} scope="col" title={c.title} className={`${ruled} ${headBase} px-2 text-right lg:px-3`}>{c.head}</th>
                ))}
                <th scope="col" className={`${ruled} ${headBase} pr-0 pl-3 text-left ${RANGE_WIDTH}`}>
                  <span className="block whitespace-normal">10–90% Outcome Range</span>
                  <span aria-hidden="true" className="relative mt-1 block h-4 font-normal tracking-normal normal-case">
                    <span className="absolute left-0">{scale.min}</span>
                    <span className="absolute left-1/2 -translate-x-1/2">{mid}</span>
                    <span className="absolute right-0">{scale.max}</span>
                  </span>
                </th>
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
                const season = started ? e.form?.this_season : e.form?.last_season;
                // His AFL Fantasy positions, then his team-sheet tag (INT, Emergency, Expected); under them on phones, where
                // a wider column would push the projected score off the screen.
                const tags = (
                  <span className="flex items-center gap-x-1.5 gap-y-0.5 whitespace-nowrap max-sm:w-[4.5rem] max-sm:flex-wrap">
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
                        <span className="flex w-[11rem] items-center gap-1.5 sm:w-[13rem] sm:gap-2 lg:w-[15.5rem]">
                          <span className="cond w-6 shrink-0 text-right text-lg leading-none text-muted sm:w-7">
                            {i + 1}
                          </span>
                          <ClubChip club={club} />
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
                          <span className="sr-only">{e.unadjusted ? "Wet-adjusted projected score " : "Projected score "}</span>
                          {e.expected_score.toFixed(2)}
                        </span>
                      </td>
                      <td className={`${ruled} px-2 py-1`}>
                        <span className="flex items-center gap-1.5 text-xs text-muted">
                          {/* "vs" at home, "@" away, in one fixed slot so the chips line up. */}
                          <span aria-hidden="true" className="w-4 shrink-0 text-center">
                            {r.side === "home" ? "vs" : "@"}
                          </span>
                          <ClubChip club={opponent} />
                          <span className="sr-only">{r.side === "home" ? "vs" : "at"} {opponent.name}</span>
                          <WetMark weather={r.fixture.weather} />
                        </span>
                      </td>
                      <td title={e.dvp ? `${e.dvp.position} v ${opponent.name}, ${data.dvp_season}: ${signed(e.dvp.diff, 1)} points on their usual scores` : undefined}
                          className={`${ruled} px-2 py-1 text-right tabular-nums ${e.dvp ? DVP_FILL[band(e.dvp.diff, 1)] : ""}`}>
                        {e.dvp ? signed(e.dvp.diff, 1) : NONE}
                      </td>
                      <td title={season ? `${season[1]} ${season[1] === 1 ? "game" : "games"} in ${averageSeason}` : undefined}
                          className={`${ruled} px-2 py-1 text-right tabular-nums lg:px-3`}>
                        {season ? season[0].toFixed(1) : NONE}
                      </td>
                      {FORM.map((c) => {
                        const scores = c.scores(e.form);
                        return (
                          <td key={c.head} title={c.detail(e.form)} className={`${ruled} px-2 py-1 text-right tabular-nums lg:px-3`}>
                            {scores.length === 0 ? NONE : average(scores).toFixed(c.head === "L1" ? 0 : 1)}
                          </td>
                        );
                      })}
                      <td className={`${ruled} py-1 pr-0 pl-3 ${RANGE_WIDTH}`}>
                        <RangeMark estimate={e} scale={scale} width="w-full" />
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
