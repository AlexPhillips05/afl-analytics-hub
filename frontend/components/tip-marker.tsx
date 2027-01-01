import { CrossIcon, EqualsIcon, LockIcon, TickIcon } from "@/components/icons";
import type { Game } from "@/lib/api";
import { capitalise, percent, predictedScore, resultScore, signedBits, tipMarginText } from "@/lib/format";
import { marketView } from "@/lib/market";
import { team } from "@/lib/teams";

/** Who was tipped, at what chance, and how it came out. */
export function tipOf(game: Game) {
  const tipIsHome = game.tip === game.home_team;
  const tipped = team(game.tip);
  const chance = tipIsHome ? game.home_win_prob : 1 - game.home_win_prob;
  const outcome = !game.result
    ? "pending"
    : game.result.home_margin === 0
      ? "draw"
      : game.result.tip_correct
        ? "correct"
        : "wrong";
  return { tipIsHome, tipped, chance, outcome } as const;
}

const OUTCOME_LABEL = { pending: "Tip", correct: "Correct tip", wrong: "Wrong tip", draw: "Draw, counted as correct. Tip" };

/**
 * The model's voice: a fluoro marker with the tipped club's code and win chance. A correct tip keeps the fluoro and
 * gains a tick; a wrong one loses it, outlined and struck through. Never red or green: club colours own those.
 */
/**
 * A round's markers share one minimum width, `--tip-w` (set by the page from tipColumnWidth), so they line up as a
 * column; the tips table's "Tip" heading uses the same width to sit the next heading over the detail line. A marker is
 * never narrower than its content plus 8px a side, so an unusual one (a 100% chance) grows rather than clips.
 */
export const TIP_MARKER_WIDTH = "min-w-[var(--tip-w,8.125rem)]";

/**
 * The tip column's width for a round: the widest marker content (the condensed "GWS 99%", 91px) plus 8px a side, and
 * 22px more once any game has a result, for the tick, cross or equals and its gap.
 */
export function tipColumnWidth(games: Pick<Game, "result">[]): string {
  return games.some((g) => g.result) ? "8.125rem" : "6.75rem";
}

export function TipMarker({ game }: { game: Game }) {
  const { tipped, chance, outcome } = tipOf(game);
  const wrong = outcome === "wrong";
  const Icon = outcome === "correct" ? TickIcon : outcome === "wrong" ? CrossIcon : outcome === "draw" ? EqualsIcon : null;
  return (
    <p
      className={`cond inline-flex h-9 ${TIP_MARKER_WIDTH} shrink-0 items-center justify-center gap-1.5 px-2 text-[1.625rem] leading-none whitespace-nowrap ${
        wrong ? "text-ink ring-[1.5px] ring-ink ring-inset" : "marker-edge bg-marker text-marker-ink"
      }`}
    >
      <span className="sr-only">
        {OUTCOME_LABEL[outcome]}: {tipped.name}, {percent(chance)} chance.
      </span>
      {Icon ? <Icon className="size-4" /> : null}
      <span aria-hidden="true" className={wrong ? "line-through decoration-[1.5px]" : undefined}>
        {tipped.code} {percent(chance)}
      </span>
    </p>
  );
}

/**
 * When the betting market tips the other club, one more line under the detail: its club and chance before the game,
 * its club and a tick or cross once played. Graphite and ink only: the market is never the model's voice (no fluoro).
 */
function MarketFlag({ game }: { game: Game }) {
  const m = marketView(game);
  if (!m?.disagrees) return null;
  const Icon = m.correct === null ? null : m.correct ? TickIcon : CrossIcon;
  return (
    <span className="flex items-center gap-1 text-xs leading-5 text-muted">
      Bookmakers:{" "}
      {/* Once played, the tick or cross replaces the chance (the column is too narrow for both; Working has it). */}
      <span className="font-semibold text-ink">
        {m.tipped.code}
        {Icon ? null : ` ${percent(m.chance)}`}
      </span>
      {Icon ? <Icon className="size-3 shrink-0 text-ink" /> : null}
      {m.correct !== null ? (
        <span className="sr-only">{m.correct ? " Bookmakers' tip correct" : " Bookmakers' tip wrong"}</span>
      ) : null}
    </span>
  );
}

/** The predicted score after the margin: "101–92", home first as on the bar, or "about 85 each" in a near coin-flip. */
function PredictedScoreText({ game, tipIsHome }: { game: Game; tipIsHome: boolean }) {
  const score = predictedScore(game.pred_total!, game.pred_home_margin, tipIsHome);
  return (
    <>
      <span className="sr-only">predicted score{" "}</span>
      {"each" in score ? `about ${score.each} each` : `${score.home}–${score.away}`}
    </>
  );
}

/** The line under the marker: the margin before the game, the result after it; a market flag when it disagrees. */
export function TipDetail({ game }: { game: Game }) {
  const { tipIsHome } = tipOf(game);
  const { result } = game;
  if (result) {
    const home = team(game.home_team);
    const away = team(game.away_team);
    const { home_score: h, away_score: a } = result;
    const score = resultScore(h, a, home.code, away.code);
    return (
      <div className="flex min-w-0 flex-col text-[0.8125rem] leading-5 whitespace-nowrap">
        <span className="font-semibold">{score}</span>
        <span className="text-muted">
          Off by {Math.round(result.margin_error)} pts · {signedBits(result.bits)} bits
        </span>
        <MarketFlag game={game} />
      </div>
    );
  }
  const margin = capitalise(tipMarginText(game.pred_home_margin, tipIsHome));   // starts its own item: "By 9 pts"
  return (
    <div className="flex min-w-0 flex-col whitespace-nowrap">
      {/* The score wraps under the margin when the column is too narrow. Its dot sits in a 12px lane at its left that the
          clip hides at the start of a line, so a wrapped line never starts with a dot. */}
      <div className="overflow-hidden text-[0.8125rem] leading-5 text-muted">
        <p className="-ml-3 flex flex-wrap">
          <span className="flex items-center gap-1.5 pl-3">
            {game.locked ? (
              <>
                <LockIcon className="size-3.5" />
                <span>
                  Locked{" "}<span className="sr-only">at first bounce{" "}</span>· {margin}
                </span>
              </>
            ) : (
              <span className="font-semibold text-ink">{margin}</span>
            )}
          </span>
          {game.pred_total != null ? (
            <span className="pl-3">
              <span aria-hidden="true" className="-ml-3 inline-block w-3 text-center">·</span>
              <PredictedScoreText game={game} tipIsHome={tipIsHome} />
            </span>
          ) : null}
        </p>
      </div>
      <MarketFlag game={game} />
    </div>
  );
}
