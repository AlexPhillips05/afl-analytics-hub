import type { CSSProperties } from "react";

import { GameTime } from "@/components/game-time";
import { TeamFields } from "@/components/team-fields";
import { CrossIcon, EqualsIcon, TickIcon } from "@/components/icons";
import { isPale, readableTextOn } from "@/lib/color";
import type { BrownlowGame, BrownlowGames as Games, GamePlayerVotes } from "@/lib/api";
import { formatChance, roundName } from "@/lib/brownlow";
import { fieldColours, team, type Team } from "@/lib/teams";

/** A club's code on its colour, the size of a player row's chip. */
const swatchStyle = (colour: string): CSSProperties => ({
  background: colour,
  color: readableTextOn(colour),
  boxShadow: `inset 0 0 0 1px ${isPale(colour) ? "var(--field-edge-pale)" : "var(--field-edge)"}`,
});

function ClubChip({ club, colour }: { club: Team; colour: string }) {
  return (
    <span
      aria-hidden="true"
      className="cond inline-flex h-5 w-9 shrink-0 items-center justify-center text-xs leading-none"
      style={swatchStyle(colour)}
    >
      {club.code}
    </span>
  );
}

// The player rows' number columns, shared with the column heads.
const COL = {
  p3: "w-14 shrink-0 text-right",
  expected: "flex w-14 shrink-0 justify-center",
  actual: "w-10 shrink-0 text-center",
};

const one = (n: number) => n.toFixed(1);

/** The picked player's row (from a sheet cell): an 8% ink tint, as the sheet's winner row, edged by a 3px ink bar;
 * it reaches 8px either side so the row's content stays in line with the others. Never fluoro. */
const PICKED_ROW = "-mx-2 px-2 bg-[color-mix(in_srgb,var(--ink)_8%,var(--ground))] shadow-[inset_3px_0_0_var(--ink)]";

/** Each player's chip wears the colour his club wears in this game's band (the away club's clash colour when the two
 * primaries clash), so a chip always matches its field. */
function Players({ game, counted, colours, picked }: {
  game: BrownlowGame; counted: boolean; colours: { home: string; away: string }; picked?: string;
}) {
  // The top players by expected votes; then (each group after a dashed rule) any others who polled, in the order
  // given, and the picked player when he is outside the top and did not poll.
  const top = game.players.filter((p) => !p.outside_top).sort((a, b) => b.expected_votes - a.expected_votes);
  const polled = game.players.filter((p) => p.outside_top && counted && (p.actual_votes ?? 0) > 0);
  const rest = game.players.filter((p) => p.outside_top && !polled.includes(p));
  const players = [...top, ...polled, ...rest];
  const groupLabel = new Map<GamePlayerVotes, string>();
  if (polled.length > 0) groupLabel.set(polled[0], "Also polled");
  if (rest.length > 0) groupLabel.set(rest[0], `Outside the top ${top.length}`);
  // The model's call for the 3 votes: the player with the best chance of them (not always the top expected).
  const lead = top.reduce<GamePlayerVotes | null>((best, p) => (best !== null && p.p3 <= best.p3 ? best : p), null);
  return (
    <ol className="flex flex-col">
      {players.map((p) => {
        const club = team(p.team);
        const isLead = p === lead;
        const label = groupLabel.get(p);
        const isPicked = p.player_id === picked;
        return (
          <li
            key={p.player_id}
            aria-current={isPicked ? "true" : undefined}
            className={`flex items-center gap-2 border-t py-1.5 text-sm leading-5 first:border-t-0 ${
              label ? "flex-wrap border-dashed border-rule-strong" : ""
            } ${isPicked ? PICKED_ROW : ""}`}
          >
            {label ? (
              <span className="basis-full text-xs leading-4 font-semibold text-muted">{label}</span>
            ) : null}
            <ClubChip club={club} colour={p.team === game.home_team ? colours.home : colours.away} />
            <span className="ml-1 min-w-0 grow font-semibold">
              {p.name}
              <span className="sr-only"> ({club.name})</span>
            </span>
            <span className={`${COL.p3} text-muted`}>
              <span className="sr-only">Chance of 3 votes </span>
              {formatChance(p.p3)}
            </span>
            <span className={COL.expected}>
              <span
                className={`cond inline-flex h-6 w-11 items-center justify-center text-base leading-none ${
                  isLead ? "marker-edge bg-marker text-marker-ink" : ""
                }`}
              >
                <span className="sr-only">Expected votes </span>
                {one(p.expected_votes)}
              </span>
            </span>
            {counted && p.actual_votes !== null ? (
              <span
                aria-label={`Actual votes ${p.actual_votes}`}
                className={`cond ${COL.actual} text-base leading-none`}
              >
                {p.actual_votes}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** "BRI 126 – 83 SYD" once played. */
function scoreText(game: BrownlowGame, home: Team, away: Team): string | null {
  if (game.home_score === null || game.away_score === null) return null;
  return `${home.code} ${game.home_score} – ${game.away_score} ${away.code}`;
}

/** The result in words, as on the tips page: "CAR won 92–80", winner's score first; "Drawn 80–80". */
export function resultText(game: BrownlowGame, home: Team, away: Team): string | null {
  const { home_score: h, away_score: a } = game;
  if (h === null || a === null) return null;
  return h === a ? `Drawn ${h}–${a}` : h > a ? `${home.code} won ${h}–${a}` : `${away.code} won ${a}–${h}`;
}

/** The stored tip the club fields are sized by: "Tip FRE 64%". */
function tipText(prob: number, home: Team, away: Team): string {
  return prob >= 0.5 ? `Tip ${home.code} ${Math.round(prob * 100)}%` : `Tip ${away.code} ${Math.round((1 - prob) * 100)}%`;
}

/** The tip and how it came out, as on the tips page: a tick when the tipped club won, a cross when it lost, an
 * equals sign for a draw (counted as correct). Ink, never red or green. */
function TipOutcome({ game, home, away, prob }: { game: BrownlowGame; home: Team; away: Team; prob: number }) {
  const { home_score: h, away_score: a } = game;
  const tipIsHome = prob >= 0.5;
  const outcome = h === null || a === null ? null : h === a ? "draw" : (h > a) === tipIsHome ? "correct" : "wrong";
  const Icon = outcome === "correct" ? TickIcon : outcome === "wrong" ? CrossIcon : outcome === "draw" ? EqualsIcon : null;
  const label = { correct: "Correct tip", wrong: "Wrong tip", draw: "Draw, counted as correct" };
  return (
    <span className="flex items-center gap-1.5 font-normal text-muted">
      {tipText(prob, home, away)}
      {Icon && outcome ? (
        <>
          <Icon aria-hidden="true" className="size-5 text-ink" />
          <span className="sr-only">{label[outcome]}</span>
        </>
      ) : null}
    </span>
  );
}

function GameBlock({ game, counted, row, picked }: {
  game: BrownlowGame; counted: boolean; row: number; picked?: string;
}) {
  const home = team(game.home_team);
  const away = team(game.away_team);
  const colours = fieldColours(home, away);
  const score = scoreText(game, home, away);
  const result = resultText(game, home, away);
  return (
    <article
      id={`game-${game.fixture_id}`}
      aria-label={`${home.name} v ${away.name}`}
      className="flex scroll-mt-6 flex-col gap-4 border-t pt-4 pb-10
        target:outline-2 target:outline-offset-4 target:outline-ink"
    >
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[0.8125rem] leading-5 font-semibold">
        <GameTime iso={game.start_time} confirmed />
        {result && game.home_win_prob !== null ? (
          <span className="flex items-baseline gap-2">
            <span data-result="" className="cond text-lg leading-none tabular-nums">{result}</span>
            <TipOutcome game={game} home={home} away={away} prob={game.home_win_prob} />
          </span>
        ) : null}
      </p>
      {game.home_win_prob !== null ? (
        // The tip: each club's field sized by its win chance, meeting at the seam (as on the home page).
        <TeamFields home={home} away={away} homeWinProb={game.home_win_prob} row={row} wideNames />
      ) : (
        <p data-score-line="" className="flex items-center gap-2 text-sm leading-6 font-semibold">
          <ClubChip club={home} colour={colours.home} />
          <span>{home.name}</span>
          {score ? <span className="cond tabular-nums">{game.home_score} – {game.away_score}</span> : <span>v</span>}
          <span>{away.name}</span>
          <ClubChip club={away} colour={colours.away} />
        </p>
      )}
      {game.players.length > 0 ? (
        <Players game={game} counted={counted} colours={colours} picked={picked} />
      ) : (
        <p className="text-sm leading-6 text-muted">Votes estimated once the coaches votes are in</p>
      )}
    </article>
  );
}

/** Heads for the player rows' numbers, once at the top of each grid column. */
function ColumnHeads({ counted, className = "" }: { counted: boolean; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`flex items-end gap-2 pb-2 text-xs leading-4 font-semibold text-muted ${className}`}
    >
      <span className="grow" />
      <span className={COL.p3}>3-vote<br />chance</span>
      <span className={COL.expected}>Expected</span>
      {counted ? <span className={COL.actual}>Actual</span> : null}
    </div>
  );
}

/** The chosen round's games with each one's five likeliest vote-getters; sheet cells link here by game id, and the
 * cell's player (`picked`) is highlighted in his game. */
export function BrownlowGames({ data, asOf, picked }: { data: Games; asOf: number; picked?: string }) {
  return (
    <section id="games" aria-labelledby="games-heading" className="flex scroll-mt-6 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="games-heading" className="cond text-2xl leading-none">{roundName(data.round)} games</h2>
        {data.round !== asOf ? (
          <p className="text-sm leading-6 text-muted">
            The count above is as of {roundName(asOf)}; these are {roundName(data.round)}&apos;s games.
          </p>
        ) : null}
      </div>
      {data.games.length === 0 ? (
        <p className="text-sm leading-6 text-muted">No games with Brownlow votes this round.</p>
      ) : (
        <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-2">
          <ColumnHeads counted={data.counted} />
          {data.games.length > 1 ? <ColumnHeads counted={data.counted} className="hidden lg:flex" /> : null}
          {data.games.map((g, i) => (
            <GameBlock key={g.fixture_id} game={g} counted={data.counted} row={i} picked={picked} />
          ))}
        </div>
      )}
    </section>
  );
}
