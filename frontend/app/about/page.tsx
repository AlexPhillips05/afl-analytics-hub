import type { Metadata } from "next";
import Link from "next/link";

import { WorkingPanel } from "@/components/working-panel";
import { UPCOMING } from "@/lib/samples";

export const metadata: Metadata = {
  title: "About the model",
  description: "How the tips are made, what the numbers mean, and how accuracy is measured.",
};

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="flex scroll-mt-8 flex-col gap-3 border-t pt-6">
      <h2 id={`${id}-heading`} className="cond text-[1.625rem] leading-tight">
        {title}
      </h2>
      <div className="flex max-w-[68ch] flex-col gap-3 text-base leading-7">{children}</div>
    </section>
  );
}

function Term({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-dashed py-3 sm:grid-cols-[11rem_1fr] sm:gap-6">
      <dt className="font-semibold">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function AboutPage() {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-10 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:px-12">
      <header className="flex max-w-[68ch] flex-col gap-4">
        <h1 className="cond text-[2.75rem] leading-[0.95] sm:text-[3.5rem]">About the model</h1>
        <p className="text-lg leading-8 text-muted">
          Every AFL game gets a tip, a win chance and a predicted margin, made by a rating model built from results
          going back to 2000. Every number on the tips page can be traced back to two ratings and a ground. Here is
          how.
        </p>
      </header>

      <Section id="ratings" title="Ratings, in a sentence">
        <p>
          Every team has a rating. Beat a team the ratings said you would beat and yours barely moves; beat one you
          weren&apos;t expected to, or win by more than expected, and it rises more. This is an{" "}
          <strong>Elo rating</strong>, the same idea used to rank chess players, adapted for footy.
        </p>
      </Section>

      <Section id="inputs" title="What goes into a rating">
        <ul className="flex list-[square] flex-col gap-2 pl-5 marker:text-muted">
          <li>
            <strong>Scoring shots count more than the scoreboard.</strong> Kicking accuracy on the day is partly luck,
            so a team that creates more shots is rated as having played better, even if it lost a close one.
          </li>
          <li>
            <strong>Where the game is played.</strong> Home teams get a boost, and a bigger one when the visitors
            have travelled interstate. Each club also builds up its own record at each ground.
          </li>
          <li>
            <strong>The season so far.</strong> Ratings move quickly in the opening rounds, when lists have changed
            over summer, and settle as the season goes on.
          </li>
          <li>
            <strong>Last season, partly.</strong> Over the summer every rating is pulled part of the way back towards
            average, because lists and coaches change.
          </li>
        </ul>
      </Section>

      <section
        id="the-working"
        aria-labelledby="the-working-heading"
        className="flex scroll-mt-8 flex-col gap-4 border-t pt-6"
      >
        <h2 id="the-working-heading" className="cond text-[1.625rem] leading-tight">
          The working, for one game
        </h2>
        <p className="max-w-[68ch] text-base leading-7">
          Open <strong>Working</strong>{" "}on any game to see this. Each side&apos;s strength is its Elo rating plus its
          venue adjustment at that ground. The gap between the two strengths sets the win chance, and the margin
          comes from the same gap. Here it is for Sydney v Geelong at the SCG, 2027 Round 1:
        </p>
        <div className="border-y-[1.5px] border-rule-strong">
          <WorkingPanel game={UPCOMING} />
        </div>
      </section>

      <Section id="what-tips-mean" title="What the tips mean">
        <dl>
          <Term term="The tip">The team the model thinks is more likely to win.</Term>
          <Term term="The percentage">
            Its chance of winning. A 62% tip should come in about 62 times in 100; a 51% tip is close to a coin flip.
            The seam in each game sits at this point, and the dashed line marks 50%.
          </Term>
          <Term term="The margin">
            How much it expects to win by (&ldquo;by 9 pts&rdquo;). When a game is very close the margin can round to
            nothing, shown as &ldquo;a point either way&rdquo;.
          </Term>
          <Term term="Locked">
            Tips can change during the week as other results come in, but once a game starts its tip is frozen and
            never changed, so the record is a true record.
          </Term>
        </dl>
      </Section>

      <Section id="how-we-measure" title="How we measure">
        <dl>
          <Term term="Tips and accuracy">
            How many winners the model tipped, and the share that came in. A draw counts as correct.
          </Term>
          <Term term="MAE">
            Mean absolute error: how far the predicted margin was from the real one, in points, on average. Lower is
            better: an MAE of 26 means the margin was out by about four goals a game.
          </Term>
          <Term term="Bits">
            Rewards confidence that turns out right and punishes confidence that turns out wrong. A 50% tip scores 0;
            a confident correct tip scores up to 1; a confident wrong tip goes negative. It is the fairest single
            measure of probability tips, and the one the{" "}
            <a href="https://squiggle.com.au/leaderboard/" className="font-semibold underline">
              Squiggle leaderboard
            </a>{" "}
            uses to rank AFL models.
          </Term>
          <Term term="The round strip">
            In the season record, one bar per round: the fluoro part is the share of that round&apos;s tips that came
            in.
          </Term>
        </dl>
      </Section>

      <Section id="how-the-ladder-is-projected" title="How the ladder is projected">
        <p>
          The projected ladder plays out every remaining home-and-away game 10,000 times. In each run, a game&apos;s
          winner is drawn using that game&apos;s tip (a 62% tip wins 62 times in 100), and its margin and score are
          drawn around the predicted margin, so percentage moves the way it does in a real season. Each run ends with
          a full ladder; across all 10,000, the page shows how often each club finished in each place.
        </p>
        <p>
          Ratings stay as they are today inside every run, so the projection is a picture of the season from where it
          stands now. It is re-run every time the tips are updated.
        </p>
        <p>
          Because ratings don&apos;t move inside a run (in real seasons they move a lot in the early rounds), the
          chances are more confident than they should be, most of all early in the season. From 2010 to 2025, the five top-rated
          clubs before each season made the top 10 about 86% of the time (69 of 80), while a projection like this one
          puts such clubs at 94 to 98%.
        </p>
      </Section>

      <Section id="backtest" title="The backtest, and why it's honest">
        <p>
          Until the 2027 season starts, the record shown is a <strong>backtest</strong>{" "}of 2022 to 2026: the tips the
          model would have made each week. The model&apos;s settings were chosen using 2010 to 2021 only, so it never
          saw these seasons before tipping them. Over those five seasons it tipped <strong>70.3%</strong> of winners
          (1,073 games), with an MAE of <strong>26.0</strong> points and <strong>0.18</strong> bits per game.
        </p>
        <p>The live 2027 record starts from Round 1 and is kept separately.</p>
      </Section>

      <Section id="not-used" title="What the model doesn't use">
        <p>
          No betting odds, so the tips are independent of the market. No individual player data or team selections,
          and no weather. Team selection is the biggest thing it can&apos;t see, so injuries and late changes are
          worth keeping in mind.
        </p>
      </Section>

      <p className="text-sm">
        <Link href="/" className="font-semibold underline">
          Back to this round&apos;s tips
        </Link>
      </p>
    </main>
  );
}
