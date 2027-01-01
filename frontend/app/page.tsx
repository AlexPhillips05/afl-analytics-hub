import Link from "@/components/link";
import type { CSSProperties } from "react";

import { ClubSwatch } from "@/components/club-swatch";
import { GameRow } from "@/components/game-row";
import { GameTagsKey } from "@/components/game-tags";
import { Notice } from "@/components/notice";
import { RecordBar } from "@/components/record-bar";
import { RoundPicker } from "@/components/round-picker";
import { TIP_MARKER_WIDTH, tipColumnWidth } from "@/components/tip-marker";
import { ApiError, getAccuracy, getLadder, getRounds, getSeasons, getTips, type Accuracy, type Source } from "@/lib/api";
import { byes, firstWithGames, parseTipsQuery, roundStatus, sourceFor } from "@/lib/home";
import { team } from "@/lib/teams";
import { roundMark } from "@/lib/working";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function accuracyOrNull(season: number | undefined, source: Source): Promise<Accuracy | null> {
  try {
    return await getAccuracy({ season, source });
  } catch {
    return null;
  }
}

export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  const query = parseTipsQuery(await searchParams);

  let seasons, tips;
  try {
    seasons = await getSeasons();
    tips = await getTips({ ...query, source: sourceFor(seasons, query.season) });
  } catch (error) {
    const missing = error instanceof ApiError && error.status === 404;
    return (
      <Page>
        <Notice title={missing ? "No tips for that round" : "Tips are unavailable right now"}>
          {missing ? (
            <>
              That round has no tips yet, or doesn&apos;t exist.{" "}
              <Link href="/" className="font-semibold text-ink underline">
                Go to this round&apos;s tips
              </Link>
              .
            </>
          ) : (
            "The tips service isn't responding. Try again in a few minutes."
          )}
        </Notice>
      </Page>
    );
  }

  const [rounds, seasonAccuracy, latestBacktest, ladder] = await Promise.all([
    getRounds({ season: tips.season, source: tips.source }).catch(() => []),
    accuracyOrNull(tips.season, tips.source),
    accuracyOrNull(undefined, "backtest"),
    // The season's clubs, for the round's byes (none shown if the ladder is unavailable).
    getLadder({ season: tips.season }).catch(() => null),
  ]);
  // This season's record once games are played; before that (e.g. pre-season), the latest backtest season.
  const accuracy = firstWithGames(seasonAccuracy, latestBacktest);
  // The record bar's season can differ from the viewed one (pre-season it falls back to the latest backtest): its
  // round strip needs that season's full list of rounds.
  const recordRounds = !accuracy
    ? []
    : accuracy.season === tips.season && accuracy.source === tips.source
      ? rounds
      : await getRounds({ season: accuracy.season, source: accuracy.source }).catch(() => []);
  const status = roundStatus(tips.games);
  const backtest = tips.source === "backtest";
  // The round's own record (locked tips with results only), from the season accuracy already fetched.
  const roundScore = seasonAccuracy?.rounds.find((r) => r.round_number === tips.round_number && r.games > 0);
  const onBye = byes(tips.round_name, tips.games, ladder?.teams.map((t) => t.team) ?? []).map(team);
  // The status and Backtest chips keep their 12px text on the round score's 24px height.
  const chip = "cond inline-flex h-6 items-center px-1.5 text-xs tracking-wider";

  return (
    <>
      {/* Keyed by season so its round strip animates again when the season changes. */}
      {accuracy ? <RecordBar key={`${accuracy.season}-${accuracy.source}`} accuracy={accuracy} schedule={recordRounds} /> : null}
      <Page>
        <section aria-labelledby="round-heading" style={{ "--tip-w": tipColumnWidth(tips.games) } as CSSProperties}>
          <div className="flex flex-wrap items-start gap-x-4 gap-y-5 pb-5 sm:items-end sm:gap-x-6">
            <p aria-hidden="true" className="cond text-[4rem] leading-[0.78] tracking-[-0.01em] sm:text-[6rem]">
              {roundMark(tips.round_name)}
            </p>
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-none">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <h1 id="round-heading" className="cond text-[1.75rem] leading-none sm:text-[2rem]">
                  {tips.round_name} · {tips.season}
                </h1>
                <span className={`${chip} ring-[1.5px] ring-ink ring-inset`}>{status}</span>
                {backtest ? (
                  <span className={`${chip} bg-ink text-ground`}>Backtest</span>
                ) : null}
                {roundScore ? (
                  <p className="cond marker-edge bg-marker px-1.5 py-0.5 text-base leading-tight tracking-wide text-marker-ink">
                    {roundScore.tips_correct}/{roundScore.games}
                    <span className="sr-only"> tips correct this round</span>
                    <span aria-hidden="true" className="text-xs"> correct</span>
                  </p>
                ) : null}
              </div>
              <p className="max-w-[60ch] text-sm leading-6 text-muted">
                {tips.games.length} {tips.games.length === 1 ? "game" : "games"}
                {roundScore ? (
                  <>
                    {" "}· This round: MAE {(roundScore.mae ?? 0).toFixed(2)} pts,{" "}
                    {/* Total bits as the record bar shows it (bits per game x games), then the rate. */}
                    {((roundScore.bits_per_game ?? 0) * roundScore.games).toFixed(2)} bits (
                    {(roundScore.bits_per_game ?? 0).toFixed(3)} per game)
                  </>
                ) : null}
              </p>
            </div>
            <div className="w-full sm:ml-auto sm:w-auto">
              <RoundPicker seasons={seasons} rounds={rounds} season={tips.season} round={tips.round_number} />
            </div>
          </div>

          <div
            aria-hidden="true"
            className="hidden grid-cols-[11.5rem_minmax(0,1fr)_24rem] gap-x-4 pb-2 text-xs font-semibold tracking-wide text-muted uppercase lg:grid"
          >
            <span>
              <span className="text-ink">When</span> · Where
            </span>
            <span className="grid grid-cols-3 px-10">
              <span>Home</span>
              <span className="text-center whitespace-nowrap">Win chance · 50%</span>
              <span className="text-right">Away</span>
            </span>
            <span className="flex gap-3 pl-2">
              <span className={`${TIP_MARKER_WIDTH} shrink-0`}>Tip</span>
              {/* The detail line is the margin before a game and the result after it. */}
              <span>{status === "Upcoming" ? "Margin · Score" : status === "Complete" ? "Result" : "Margin · Result"}</span>
            </span>
          </div>
          {/* The dashed 50% axis runs from the first row's rule down, never through the column labels above. */}
          <div className="relative border-b lg:before:pointer-events-none lg:before:absolute lg:before:inset-y-0 lg:before:left-[calc(12.5rem+(100%-37.5rem)/2)] lg:before:border-l-2 lg:before:border-dashed lg:before:border-rule">
            {tips.games.map((game, i) => (
              <GameRow key={game.fixture_id} game={game} row={i} />
            ))}
          </div>
          <GameTagsKey games={tips.games} />
          {onBye.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-4">
              <span className="mr-1 text-xs font-semibold tracking-wide text-muted uppercase">Bye</span>
              {onBye.map((club) => (
                <span key={club.code} title={club.name} className="flex">
                  <ClubSwatch club={club} />
                </span>
              ))}
              <span className="sr-only">: {onBye.map((club) => club.name).join(", ")}</span>
            </div>
          ) : null}
        </section>
      </Page>
    </>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-8 px-4 pt-6 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      {children}
    </main>
  );
}
