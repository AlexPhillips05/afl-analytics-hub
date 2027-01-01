import Link from "@/components/link";

import type { Game, LineupNote } from "@/lib/api";
import { isPale } from "@/lib/color";
import { marginRangeText, percent, percentOneDp, predictedScore, signedBits, tipMarginText } from "@/lib/format";
import { marketView } from "@/lib/market";
import { fieldColours, team, venueName, type Team } from "@/lib/teams";
import { eloPoints, working } from "@/lib/working";

const NOTE_LABELS = { out: "Out", left: "Left", back: "Back", new: "New", in: "In" } as const;

function noteLabel(n: LineupNote): string {
  return n.change === "out_since" ? `Out since ${n.since ?? "a while"}` : NOTE_LABELS[n.change];
}

function Stack({ club, colour, elo, vai, lineup, notes, venue, strength }: {
  club: Team;
  colour: string;
  elo: number;
  vai: number;
  lineup: number | null;
  notes: LineupNote[];
  venue: string;
  strength: number;
}) {
  return (
    <div className="flex flex-col gap-1 border-t-[3px] pt-2" style={{ borderTopColor: isPale(colour) ? `light-dark(var(--rule-strong), ${colour})` : colour }}>
      <p className="cond text-lg leading-tight">{club.short}</p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 text-sm leading-6">
        <dt className="text-muted">Elo rating</dt>
        <dd className="text-right">{eloPoints(elo)}</dd>
        <dt className="text-muted">Venue, {venue}</dt>
        <dd className="text-right">{eloPoints(vai, true)}</dd>
        {lineup !== null ? (
          <>
            <dt className="text-muted">Lineup</dt>
            <dd className="text-right">{eloPoints(lineup, true)}</dd>
          </>
        ) : null}
        <dt className="border-t border-rule-strong pt-0.5 font-semibold">Strength</dt>
        <dd className="border-t border-rule-strong pt-0.5 text-right font-semibold">{eloPoints(strength)}</dd>
      </dl>
      {notes.length ? (
        <div className="text-sm leading-6 text-muted">
          <p>Ins and outs</p>
          <ul>
            {notes.map((n) => (
              <li key={`${n.team}-${n.change}-${n.player}`}>
                {noteLabel(n)}: {n.player}{n.elo !== null ? ` ${eloPoints(n.elo, true)}` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The working behind one tip, from the stored inputs: each side's Elo plus its venue adjustment (and lineup
 * adjustment, when the tip has one), the gap, and the 400-point logistic that turns the gap into the win chance. Every printed number is built from the printed parts so
 * the arithmetic adds up; when the whole-point rounding shifts the chance enough to change the tip's whole
 * percentage, the stored (unrounded) figure is shown beside it. Then the margin, and the result.
 */
/** The betting market's tip for comparison (display only; never an input to ours). */
function MarketLine({ game }: { game: Game }) {
  const m = marketView(game);
  if (!m) return null;
  return (
    <p className="text-muted">
      Bookmakers (Squiggle&apos;s consensus of the odds):{" "}
      <span className="font-semibold text-ink">
        {m.tipped.short} {percent(m.chance)}
        {m.margin !== null ? `, ${tipMarginText(m.margin, m.tipIsHome)}` : ""}
      </span>
      {m.correct !== null ? <>, {m.correct ? "correct" : "wrong"}</> : null}
    </p>
  );
}

/** The predicted score (the total split around the margin) and the range the margin lands in 8 times in 10. */
function ScoreLines({ game }: { game: Game }) {
  const tipIsHome = game.tip === game.home_team;
  const [home, away] = [team(game.home_team), team(game.away_team)];
  const [tipped, other] = tipIsHome ? [home, away] : [away, home];
  const score = game.pred_total == null ? null : predictedScore(game.pred_total, game.pred_home_margin, tipIsHome);
  const rain = Math.round(game.rain_points ?? 0);
  return (
    <>
      {score ? (
        <p className="text-muted">
          Predicted score:{" "}
          <span className="font-semibold text-ink">
            {"each" in score
              ? `about ${score.each} each`
              : `${home.short} ${score.home}, ${away.short} ${score.away}`}
          </span>
          {rain >= 1 ? `. Includes ${rain} ${rain === 1 ? "point" : "points"} off the total for rain.` : null}
        </p>
      ) : null}
      {game.margin_spread != null ? (
        <p className="text-muted">
          8 times in 10 the margin lands between{" "}
          <span className="font-semibold text-ink">
            {marginRangeText(game.pred_home_margin, game.margin_spread, tipped.short, other.short, tipIsHome)}
          </span>
        </p>
      ) : null}
    </>
  );
}

export function WorkingPanel({ game }: { game: Game }) {
  const home = team(game.home_team);
  const away = team(game.away_team);
  const venue = venueName(game.venue) ?? "venue TBC";
  const w = working(game);
  const colours = fieldColours(home, away); // the same colours the row's fields wear
  const favourite = w.gap >= 0 ? home : away;
  const tipIsHome = game.tip === game.home_team;
  const shown = w.gap >= 0 ? w.homeWinProb : 1 - w.homeWinProb;
  const stored = w.gap >= 0 ? game.home_win_prob : 1 - game.home_win_prob;
  const differs = Math.round(shown * 100) !== Math.round(stored * 100);
  return (
    <div className="grid gap-5 bg-surface px-4 py-4 md:grid-cols-[1fr_minmax(0,1.35fr)_1fr] md:gap-8 md:px-6">
      <Stack club={home} colour={colours.home} elo={w.homeElo} vai={w.homeVai} lineup={w.homeLineup} notes={game.lineup_notes.filter((n) => n.team === game.home_team)} venue={venue} strength={w.homeStrength} />
      <div className="order-last flex flex-col gap-2 text-sm leading-6 md:order-none">
        <p>
          <span className="text-muted">Gap</span>{" "}
          <strong className="cond text-lg">{eloPoints(Math.abs(w.gap))}</strong>{" "}
          <span className="text-muted">Elo points to {favourite.short}</span>
        </p>
        <p className="font-semibold">
          1 ÷ (1 + 10<sup>−{eloPoints(Math.abs(w.gap))} ÷ 400</sup>) ={" "}
          <mark className="cond marker-edge bg-marker px-1 text-base text-marker-ink">
            {percentOneDp(shown)} {favourite.short}
          </mark>
          {differs ? (
            <span className="font-normal text-muted"> ({percent(stored)} from unrounded ratings)</span>
          ) : null}
        </p>
        <p className="text-muted">
          Margin model, from the same gap: <span className="font-semibold text-ink">{tipIsHome ? home.short : away.short} {tipMarginText(game.pred_home_margin, tipIsHome)}</span>
        </p>
        <ScoreLines game={game} />
        <MarketLine game={game} />
        {game.result ? (
          <p className="text-muted">
            Result: margin off by <span className="font-semibold text-ink">{game.result.margin_error.toFixed(1)} pts</span>,{" "}
            <span className="font-semibold text-ink">{signedBits(game.result.bits)} bits</span> for this game.
          </p>
        ) : null}
        {game.lineup_source === "expected" ? (
          <p className="text-muted">
            Teams aren&apos;t named yet, so Lineup uses each club&apos;s likely 23, based on injuries and recent selection.
            Above 0 is better than the average club this round. It updates when final teams are named.
          </p>
        ) : null}
        <p className="text-muted">
          <Link href="/about#the-working" className="font-semibold text-ink underline">
            What these numbers are
          </Link>
        </p>
      </div>
      <Stack club={away} colour={colours.away} elo={w.awayElo} vai={w.awayVai} lineup={w.awayLineup} notes={game.lineup_notes.filter((n) => n.team === game.away_team)} venue={venue} strength={w.awayStrength} />
    </div>
  );
}
