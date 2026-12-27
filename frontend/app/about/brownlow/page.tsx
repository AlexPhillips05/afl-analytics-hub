import type { Metadata } from "next";
import Link from "@/components/link";

import { AboutHeader, Section } from "@/components/about-section";

export const metadata: Metadata = {
  title: "About the Brownlow predictor",
  description: "How Brownlow votes are estimated game by game, projected for the rest of the season, and tested.",
};

export default function AboutBrownlowPage() {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-10 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:px-12">
      <AboutHeader title="About the Brownlow predictor">
        Who is likely to poll in each game, and who is likely to win the medal, from the model&apos;s estimate of every
        player&apos;s votes and a simulation of the rest of the season.
      </AboutHeader>

      <Section id="how-votes-are-estimated" title="How each game's votes are estimated">
        <p>
          In every game the umpires give 3, 2 and 1 votes to their three best players. The model treats that as a
          ranking problem, not a score to guess: for each game it works out how likely each player is to be ranked
          first, second and third. It does this with a Plackett-Luce model, which turns a score for each player into a
          chance of finishing in each of the top three places.
        </p>
        <p>
          A player&apos;s score comes from how he played compared with everyone else in that game (disposals, goals,
          clearances, tackles and so on, set against the other players in the same game), the coaches&apos; votes for
          the game, and whether his team won. His role and position count too, as does his reputation from earlier
          seasons, because players who polled well before tend to poll well again. The model learned all of this
          from 2012 to 2021.
        </p>
        <p>
          It was then tested on 2022 to 2026, seasons it had never seen. Across those seasons, the player the model
          gave 3 votes was the one the umpires picked in between 53% and 71% of games, and it beat the coaches&apos;
          order (simply giving 3-2-1 to the top three coaches votes) in every season. These are backtest results: the
          estimates were made after the games, in the way they would have been made at the time.
        </p>
      </Section>

      <Section id="how-the-season-is-projected" title="How the rest of the season is projected">
        <p>
          The projection plays out the rest of the season 10,000 times. In each run, games already played are given
          votes drawn from their estimates above. Games still to come are drawn from each player&apos;s recent form,
          weighted towards his latest games and, early in a season, pulled back towards last season&apos;s level. Each
          player&apos;s chance of actually playing is allowed for too.
        </p>
        <p>
          A rating is only a best guess, so each run also gives every player one random nudge, up or down, that lasts
          the whole simulated season. It stands for the model having misjudged him all year. Some runs give a player
          a better year than his stats suggest, and some a worse one.
        </p>
        <p>
          Players ruled ineligible by a suspension still poll, as they do in the real count, but they can&apos;t win
          the medal. The rule applies from the round of the ban. If two or more players finish on the same top total,
          each is counted as a winner in that run. Across the 10,000 runs, the page shows how often each player wins,
          finishes in the top three, and the range his total is likely to fall in.
        </p>
      </Section>

      <Section id="how-it-was-tested" title="How it was tested">
        <p>
          The projection was replayed after every round of 2022 to 2026, using only what was known at that point and
          settings fitted on earlier seasons. It was compared with a simple projection: votes so far, plus the same
          rate of votes for the games left. All numbers below are backtest results.
        </p>
        <p>
          Scored on the chance each method gave the eventual winner (log loss, where lower is better), the model
          scored 2.88 against 4.30 for the simple projection. For the top three, it scored 0.0126 against 0.0211.
          When the model called a player 80 to 100% likely to finish in the top three, he did 92% of the time. And 85%
          of players&apos; actual totals fell inside the 10th to 90th percentile range the model gave them, close to
          the 80% it aims for.
        </p>
        <p>
          The first version had no nudge, and it failed this test: it was too sure of itself, giving leaders far
          higher chances than they went on to earn. The nudge fixed that.
        </p>
      </Section>

      <p className="text-sm">
        <Link href="/brownlow" className="font-semibold underline">
          Back to the Brownlow count
        </Link>
      </p>
    </main>
  );
}
