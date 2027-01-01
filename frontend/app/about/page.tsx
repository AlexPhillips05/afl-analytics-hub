import type { Metadata } from "next";
import Link from "@/components/link";

import { AboutHeader, Section, Term } from "@/components/about-section";
import { WorkingPanel } from "@/components/working-panel";
import { UPCOMING } from "@/lib/samples";

export const metadata: Metadata = {
  title: "About the model",
  description: "How the tips are made, what the numbers mean, and how accuracy is measured.",
};

export default function AboutPage() {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-10 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:px-12">
      <AboutHeader title="About the model">
        Every AFL game gets a tip, a win chance and a predicted margin, made by a rating model built from results
        going back to 2000. Every number on the tips page can be traced back to two ratings and a ground. Here is
        how. The projected ladder has{" "}
        <Link href="/about/ladder" className="font-semibold text-ink underline">
          its own page
        </Link>
        .
      </AboutHeader>

      <Section id="ratings" title="Ratings Explained">
        <p>
          Every team has a rating. Beat a team the ratings said you would beat and yours barely moves; beat one you
          weren&apos;t expected to, or win by more than expected, and it rises more. This is an{" "}
          <strong>Elo rating</strong>, the same idea used to rank chess players, adapted for footy.
        </p>
        <p>
          The{" "}
          <Link href="/ratings" className="font-semibold underline">
            Ratings
          </Link>{" "}
          page shows every club&apos;s rating after each game, as points against an average club: <strong>+13</strong>{" "}
          means the model expects that club to beat an average side by about 13 points at a neutral ground, and{" "}
          <strong>−13</strong>{" "}to lose by about as much. It&apos;s the same conversion the tips use for predicted
          margins. Each new season starts with every rating pulled part of the way back towards 0 (see below), so
          before a season starts the ladder&apos;s ratings are smaller than where the clubs finished last season.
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
          Single game working
        </h2>
        <p className="max-w-[68ch] text-base leading-7">
          Open <strong>Working</strong>{" "}on any game to see this. Each side&apos;s strength is its Elo rating plus its
          venue adjustment at that ground. The gap between the two strengths sets the win chance, and the margin
          comes from the same gap. When a club&apos;s lineup is stronger or weaker than the sides its rating was earned
          with, a <strong>Lineup</strong>{" "}line adds or takes away Elo points. Under it, an &ldquo;Ins and outs&rdquo;
          list names the biggest changes since the club&apos;s last game: who is out, who has left the club, who is
          back, who is new to the club, and regulars who have been out for a while, with the round they last played;
          the named changes don&apos;t add up to the Lineup line, which compares against a baseline (see Who&apos;s playing below). Here it is for Sydney v Geelong
          at the SCG, 2027 Round 1:
        </p>
        <div className="border-y-[1.5px] border-rule-strong">
          <WorkingPanel game={UPCOMING} />
        </div>
      </section>

      <Section id="lineups" title="Who's playing">
        <p className="max-w-[68ch] text-base leading-7">
          Each player has a value: his recent AFL Player Rating points per game, pulled towards a typical
          replacement&apos;s until he has played enough games. A side&apos;s strength is the sum over its 23 (the sub
          counts for less). Elo already knows the lineups a club has been fielding, so only the difference counts.
          Once Friday&apos;s final team sheet is out, it is this week&apos;s named 23 against the lineups the club has
          fielded recently (the baseline). Before final teams (including Thursday&apos;s extended squads), each club&apos;s likely 23
          comes from its players&apos; chances of playing, using the AFL injury list and selection, and the
          adjustment is measured against the average club that round. Expected lineups run weaker for every club, so
          mostly injuries and list changes that hit one club more than the others move the tip.
        </p>
        <p className="max-w-[68ch] text-base leading-7">
          Tested on 2022–2026 without seeing those seasons (the stored backtest on the accuracy page): MAE 25.80 vs
          25.98 points, tipping 70.8% vs 70.3%, bits 0.187 vs 0.181 per game, against plain Elo.
        </p>
      </Section>

      <Section id="what-tips-mean" title="What the tips mean">
        <dl>
          <Term term="The tip">The team the model thinks is more likely to win.</Term>
          <Term term="The percentage">
            Its chance of winning. A 62% tip should come in about 62 times in 100; a 51% tip is close to a coin flip.
            The seam in each game sits at this point, and the dashed line marks 50%.
          </Term>
          <Term term="The margin">
            How much it expects to win by (&ldquo;By 9 pts&rdquo;). When a game is very close the margin can round to
            nothing, shown as &ldquo;A point either way&rdquo;.
          </Term>
          <Term term="The predicted score">
            The points the model expects in the game, split so the two scores are exactly the predicted margin apart. The
            total comes from how many points each club has been scoring and giving up, and how high scoring the league has
            been lately. Over 2022 to 2026 it missed the real total by <strong>22.7</strong>{" "}points a game on average,
            against 23.5 for simply guessing the league&apos;s recent average. That is a small gain: how many points a game
            will have is hard to pick, so treat the score as a guide. When 5mm or more of rain is forecast at the ground,
            about 7% comes off the total (8% from 15mm); on wet games that cut the miss from 23.6 points to 22.2. Those
            figures use the rain that fell, so a forecast will do a little worse. Rain never changes the tip or its margin.
          </Term>
          <Term term="The margin range">
            In Working: the real margin should land inside it 8 times in 10. It is wide, more than 40 points either side,
            because football is that unpredictable. Over 2022 to 2026, <strong>82%</strong>{" "}of margins did.
          </Term>
          <Term term="Locked">
            Tips can change during the week as other results come in, but once a game starts its tip is frozen and
            never changed, so the record is a true record.
          </Term>
        </dl>
      </Section>

      <Section id="game-marks" title="Game of the round and upset watch">
        <dl>
          <Term term="Game of the round">
            One game in each home-and-away round: the closest one between strong clubs. It multiplies how near the tip is to
            50% by how strong the two sides are on average, lineups included.
          </Term>
          <Term term="Upset watch">
            A club at least 5 places lower on the ladder than its opponent, with a 40% chance or better. Sometimes the model
            tips the lower club outright. Marks start in Round 5, because the ladder says little before then, and use the
            ladder as it stood before the round. Over 2022 to 2026 there was about one a round, and the lower club won{" "}
            <strong>57%</strong>{" "}of them; the model had given them 51% on average.
          </Term>
        </dl>
      </Section>

      <Section id="how-we-measure" title="How we measure accuracy">
        <dl>
          <Term term="Tips and accuracy">
            How many winners the model tipped, and the share that came in. A draw counts as correct.
          </Term>
          <Term term="MAE">
            Mean absolute error: how far the predicted margin was from the real one, in points, on average. Lower is
            better: an MAE of 26 means the margin was off by about four goals a game.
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
          <Term term="Bookmakers">
            Beside the season record, the betting market&apos;s record on the same games: Squiggle&apos;s
            &quot;Punters&quot; tips, a consensus of bookmakers&apos; head-to-head odds turned into a win chance and
            margin, scored the same way. A game where the bookmakers tip the other club is marked under its tip. It is
            there for comparison only: the model never uses odds. Over 2022 to 2026 they tipped{" "}
            <strong>70.3%</strong>{" "}(754 of 1,073) to the model&apos;s 70.8%, but scored more bits (210.6 to 201.0):
            the market&apos;s chances were the better guide, helped by team news and money the model doesn&apos;t see.
          </Term>
          <Term term="Where our tips differed">
            With Bookmakers open, a second strip shows only the games where the two tips were different: a block above the
            line for each one we got right, below it for each one they did. Over 2022 to 2026 that was 89 games: we were
            right in <strong>47</strong>, they were in <strong>41</strong>{" "}and one was a draw. That is close enough to
            even to be luck.
          </Term>
          <Term term="The round strip">
            In the season record, one bar per round: the fluoro part is the share of that round&apos;s tips that came
            in.
          </Term>
        </dl>
      </Section>

      <Section id="backtest" title="The backtest & why it's honest">
        <p>
          Until the 2027 season starts, the record shown is a <strong>backtest</strong>{" "}of 2022 to 2026: the tips the
          model would have made each week. The model&apos;s settings, including how much each lineup is worth, were
          chosen using 2021 and earlier only, so it never saw these seasons before tipping them. Over those five
          seasons it tipped <strong>70.8%</strong> of winners (1,073 games), with an MAE of <strong>25.80</strong>{" "}
          points and <strong>0.187</strong> bits per game. Each backtest tip uses the lineups that actually took the
          field, which were named before each game.
        </p>
        <p>The live 2027 record starts from Round 1 and is kept separately.</p>
      </Section>

      <Section id="not-used" title="What the model doesn't use">
        <p>
          No betting odds, so the tips are independent of the market, and no weather. Players only count through
          the lineup adjustment (see Who&apos;s playing). It can&apos;t see late changes after Friday&apos;s final
          teams, and before then it works from expected lineups, so a late injury or a surprise omission is worth
          keeping in mind.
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
