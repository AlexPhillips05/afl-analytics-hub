import type { Metadata } from "next";
import Link from "next/link";

import { AboutHeader, Section, Term } from "@/components/about-section";

export const metadata: Metadata = {
  title: "About the fantasy projections",
  description:
    "How AFL Fantasy scores are projected game by game and for the season, how players are ranked, and how it " +
    "was tested.",
};

// Backtest replay of 2022 to 2026 (look 2, with the injury list and the games-played nudge), by stage of the season
// (fantasy projection report). Naive figures in brackets.
const REPLAY = [
  { stage: "Pre-season", avg: "10.9 (11.0)", games: "5.1 (5.1)", cover: "77%", total: "79%", rank: "0.76" },
  { stage: "Rounds 0 to 6", avg: "10.1 (10.5)", games: "3.9 (4.0)", cover: "77%", total: "79%", rank: "0.84" },
  { stage: "Rounds 7 to 15", avg: "9.6 (10.0)", games: "2.4 (2.3)", cover: "76%", total: "79%", rank: "0.94" },
  { stage: "Round 16 on", avg: "9.9 (10.4)", games: "0.8 (0.9)", cover: "77%", total: "82%", rank: "0.99" },
];

const head = "pb-2 pr-4 text-right text-xs font-semibold tracking-wide text-muted uppercase";
const cell = "py-2 pr-4 text-right";

export default function AboutFantasyPage() {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-10 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:px-12">
      <AboutHeader title="About the fantasy projections">
        What each player is likely to score in his next game and over the season, in AFL Fantasy points, and how
        those projections rank players for a draft.
      </AboutHeader>

      <Section id="next-game" title="How a player's next game is projected">
        <p>
          AFL Fantasy points are just counted stats with a price on each: a kick, a handball, a mark, a tackle, a free
          kick for or against, a hitout, a goal and a behind. So the model doesn&apos;t guess the score directly. It
          projects how long the player will be on the ground, then how many of each of those nine things he does per
          minute, and multiplies them out with the AFL Fantasy points for each.
        </p>
        <p>
          Both parts lean on recent form (a short and a long memory), his role and position as named in the team
          sheet, how many frees and tackles the opponent usually concedes, his club&apos;s chance of winning, and
          whether he plays at home. Before team sheets are out, it projects the 23 players on each club&apos;s current
          list most likely to play (so a player traded in, or back from injury, can appear), and the team sheets
          take over once they are named.
        </p>
        <p>
          A score is never exact, so each projection comes with a range. The model plays the game out thousands of
          times, drawing his time on the ground and each stat with the spread seen in past games, and reports the
          10th to 90th percentile of the results. The range is a guide to how wide the spread is, not a promise.
        </p>
      </Section>

      <Section id="season" title="How the rest of the season is projected">
        <p>
          The season projection adds up every game still to come. For each, it takes the player&apos;s expected score
          (the next-game model above) and his chance of playing. That chance comes from how many of his club&apos;s
          recent games he has missed, the share of games he has played this season and last, his age and how many
          games he has played, and how far ahead the game is. Before the season starts it reads those differently: a
          player who missed the last few games of last season has usually recovered over the summer, so that matters
          far less than it would mid-season.
        </p>
        <p>
          It also uses the AFL&apos;s weekly injury list. A listed player&apos;s estimated return (&quot;Test&quot;,
          &quot;1–2 weeks&quot;, &quot;Season&quot; and so on) sets his chance for the games it covers, from how often
          players with that estimate actually played in past seasons; after that, the model takes over again. A list
          more than 10 days old is ignored.
        </p>
        <p>
          The projection then plays out the rest of the season 2,000 times. In each run a player plays or misses each
          game by his chance, and scores around his expected score. Each run also gives every player one random
          nudge, up or down, that lasts the whole simulated season, standing for the model having misjudged him all
          year. Without it the ranges came out far too narrow. A second nudge does the same for how often he plays:
          real seasons tend to be &quot;plays nearly every game&quot; or &quot;misses a run with injury&quot;, not a
          game missed here and there, and games played drawn one at a time came out far too predictable.
        </p>
        <p>
          An age curve adjusts expected scores slightly, by about 0 to 6%. It matters most before the season starts,
          when there is no recent form to go on, and it was kept because it helped on earlier seasons, by a small
          margin.
        </p>
      </Section>

      <Section id="tested" title="How it was tested">
        <p>
          The next-game model was fitted on 2012 to 2021 and then tested once on 2022 to 2026, seasons it had not
          seen. These are backtest results. Across 49,160 player games, its average miss was 16.5 points, against
          17.3 for a simple recent-average baseline. Its 10th to 90th percentile ranges held the real score 76% of
          the time, a little under the 80% they aim for.
        </p>
        <p>
          The season projection was replayed after every round of 2022 to 2026, using only what was known then and
          settings fitted on earlier seasons. It was compared with a simple projection: the player&apos;s average so
          far, pulled towards last season&apos;s, for as many games as his club usually selects him. All figures
          below are backtest results, with the simple projection in brackets.
        </p>
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full max-w-[44rem] border-collapse text-sm">
            <caption className="pb-3 text-left font-semibold">
              Replay by stage of the season, backtest 2022 to 2026
            </caption>
            <thead>
              <tr className="border-b">
                <th
                  scope="col"
                  className="pb-2 pr-4 text-left text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Stage
                </th>
                <th scope="col" className={head}>Average, points off</th>
                <th scope="col" className={head}>Games left, off by</th>
                <th scope="col" className={head}>Average in range</th>
                <th scope="col" className={head}>Total in range</th>
                <th scope="col" className={head}>Rank match</th>
              </tr>
            </thead>
            <tbody>
              {REPLAY.map((r) => (
                <tr key={r.stage} className="border-b border-dashed">
                  <th scope="row" className="py-2 pr-4 text-left font-semibold">{r.stage}</th>
                  <td className={cell}>{r.avg}</td>
                  <td className={cell}>{r.games}</td>
                  <td className={cell}>{r.cover}</td>
                  <td className={cell}>{r.total}</td>
                  <td className={cell}>{r.rank}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted">
          Average: the average points the projected season average was off by (lower is better). Games left: the
          number of games off by. Average and total in range: how often a player&apos;s real season average (or
          total) fell inside the 10th to 90th percentile range (aim: 80%). Rank match: how closely the projected order of players with 10 or
          more games matched the real order (1 is identical).
        </p>
        <p>
          The projected season average beat the simple projection at every stage, by 0.15 to 0.5 points. Before the
          season, the model&apos;s top 50 included on average 32 of the real top 50.
        </p>
      </Section>

      <Section id="weak-spots" title="Where it falls short">
        <p>
          How many games a player will play is only about as good as the simple projection: a little better overall
          (2.42 games off against 2.43) and early and late in the season, level before the season (5.15 against
          5.13) and a little worse mid-season (2.39 against 2.30). Injuries and selection are hard to see from results alone;
          the injury list helps most once a player is on it.
        </p>
        <p>
          Season-total ranges were far too narrow before the games-played nudge (38% of real totals inside before the
          season); they now hold 79 to 82%. Season average ranges sit a little under target (76 to 77%), and
          next-game ranges are a little narrow too (76%). This replay is the second look at 2022 to 2026, after
          those fixes; the first is in the project&apos;s records.
        </p>
        <p>
          In 2025 the projected average was worse than the simple projection (10.5 against 10.3 points off). The
          replay also began each season with the clubs&apos; lists as they ended it, a small hindsight in who was
          included.
        </p>
      </Section>

      <Section id="rankings" title="Tiers, VORP and league settings">
        <dl>
          <Term term="Tiers">
            The rankings are cut into tiers where the drop from one player to the next is unusually big: at least
            twice the typical gap among the players around him, and at least a point (20 for season totals). A
            normal tier has at least 8 players. An exceptionally big gap, at least three times the typical one and at
            least 3 points (60 for season totals), breaks a tier early, once it has at least 3 players. That gives a
            lone leader, or the drop after the rucks, a break of its own. A tier never runs past 25 players: at 25
            it is cut at the biggest gap among its last 10, never between two players who show the same number, even
            if that gap is smaller than the minimum.
          </Term>
          <Term term="VORP">
            Value over replacement: how many points per round a player scores above the best player who would be
            left for you at his position when your team is full. It lets you compare a ruck with a midfielder. It
            counts each position&apos;s starting spots for your league, any FLEX spots, and the interchange bench
            (INT), which is positionless: it takes the best players left across the league, at any position. So it
            changes when you change the settings.
          </Term>
          <Term term="VORP basis">
            Per round (the default) measures a player by his expected points per remaining round, so the games he is
            expected to miss through injury, rest or selection count as zero: 100 a game over 18 of 20 rounds is 90
            a round. Per game played measures him only by his average when he plays, as if your interchange covers
            every game he misses. Use per game played if your league has a deep bench and you swap players in each
            week; otherwise per round is the honest number. Your own rankings in draft mode use the same choice.
          </Term>
          <Term term="League settings">
            Number of teams (6 to 20), starting spots for defenders, midfielders, rucks and forwards (any of them can
            be 0), FLEX spots (0 to 4: a starting spot any player can fill, whatever his positions) and interchange
            (INT) spots. The defaults are 10 teams, 2 DEF, 3 MID, 1 RUC, 2 FWD, no FLEX and 4 on the interchange. A
            player fills a spot at one of his own positions first, then a FLEX spot, then the interchange. A player
            who fits more than one position is rostered at his scarcest open position, while his VORP is measured at
            whichever eligible position gives him the most value.
          </Term>
        </dl>
      </Section>

      <Section id="positions" title="Positions">
        <p>
          Positions are AFL Fantasy&apos;s own, so a player can have two or three (MID and FWD, say). Each season
          starts from the positions AFL Fantasy publishes before it in its every-player, every-position list. During
          the season AFL Fantasy adds positions three times, usually after rounds 5, 11 and 17, and each update
          applies from the next round, so a past season ranks players at the positions coaches could pick them in at
          that point. Where AFL Fantasy doesn&apos;t list a player, for example a new draftee, the model uses the line
          he was last named in on a team sheet, and the rankings mark him with a small &quot;Lineup&quot; tag.
        </p>
      </Section>

      <p className="text-sm">
        <Link href="/fantasy" className="font-semibold underline">
          Back to the fantasy rankings
        </Link>
      </p>
    </main>
  );
}
