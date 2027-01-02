import type { Metadata } from "next";
import Link from "@/components/link";

import { AboutHeader, Section, Term } from "@/components/about-section";

export const metadata: Metadata = {
  title: "About the fantasy projections",
  description:
    "How AFL Fantasy scores are projected game by game and for the season, how players are ranked, and how it " +
    "was tested.",
};

// Backtest replay of 2022 to 2026 (look 7, with the model for new players), by stage of the season
// (fantasy projection report). Naive figures in brackets.
const REPLAY = [
  { stage: "Pre-season", avg: "9.3 (11.0)", games: "4.7 (5.1)", cover: "78%", total: "81%", rank: "0.81" },
  { stage: "Rounds 0 to 6", avg: "8.9 (10.5)", games: "3.8 (4.0)", cover: "78%", total: "82%", rank: "0.86" },
  { stage: "Rounds 7 to 15", avg: "8.8 (10.0)", games: "2.3 (2.3)", cover: "77%", total: "82%", rank: "0.94" },
  { stage: "Round 16 on", avg: "9.5 (10.4)", games: "0.8 (0.9)", cover: "77%", total: "84%", rank: "0.99" },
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
          take over once they are named. Last, the projection moves a tenth of the way towards his average so far this
          season, once he has played a game.
        </p>
        <p>
          It also looks at who else is playing. If a club&apos;s main ruck is out, the other ruck is projected to take
          on more of the ruck work, and when the main ruck returns he gives it back. Midfielders are treated the same
          way, using each player&apos;s share of the club&apos;s clearances. This is only as good as the team news. The
          season rankings don&apos;t allow for teammates in and out: when we checked, it didn&apos;t make them more accurate.
        </p>
        <p>
          A score is never exact, so each projection comes with a range: the 10th to 90th percentile of what he
          might score. It comes from how far the model&apos;s past projections missed by, for players projected at
          a similar score. Misses grow only a little with the score, so a player projected at 100 gets a range about
          60 points wide, and one projected at 50 about 48. The range is a guide to how wide the spread is, not a
          promise.
        </p>
      </Section>

      <Section id="season" title="How the rest of the season is projected">
        <p>
          The season projection adds up every game still to come. For each, it takes the player&apos;s expected score
          (the next-game model above) and his chance of playing. That chance comes from how many of his club&apos;s
          recent games he has missed, the share of games he has played this season and last, his age and how many
          games he has played, how well he has been scoring, whether he finished last season in the side, and how far
          ahead the game is. A club always fields 23 players, so the chances for each club&apos;s game are then adjusted
          to add up to 23. Before the season starts it reads those differently: a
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
        <p>
          A second model then checks the projected average from another direction. It ignores single games and looks at
          whole seasons: how players with a similar scoring record, age and role went the next year, compared with the
          league average. Games cut short by injury are left out of his past averages. Before the season it makes up 40%
          of the projected average, rising to 70% for players projected at 100 or more, and that share halves once he has
          played two games. His next-game projection takes
          half of the same correction: on 2022 to 2026 that helped slightly in the first six rounds.
        </p>
        <p id="this-season">
          Once the season is under way, his recent scores already feed the single-game projections. On top of that, his
          projected average for the games still to come moves towards what he has averaged so far, leaving out games cut
          short by injury: a tenth of the remaining gap after one game, about a sixth after five, and never more than a
          fifth. That extra step is small because hot and cold starts mostly fade.
        </p>
        <p>
          <strong>Why his next game and his average can differ.</strong>{" "}
          The two projections answer different questions, and in past seasons they were about 3 points apart on average, and
          5 or more apart for about one player in nine. A single game depends on the opponent, who else is playing, and whether he is
          named on the bench or in a new role. When they were 5 or more apart and he was named on the bench, the next-game
          projection was closer to that game&apos;s score about three times in four. With no change of role, neither was
          reliably closer.
        </p>
        <p id="new-players">
          Players with five or fewer AFL games have little or nothing to go on, so a third model starts them off. It
          looks at how similar players went in their first seasons: where they were picked in the draft, their age
          and position, how long they have been on a list, and how they scored in the state leagues or under-18s
          the year before. Once practice matches have been played, those count too. His own games take over quickly as
          he plays them, and his chance of playing follows his club&apos;s selections as the season goes on. Being
          picked counts straight away: a player who has just made his debut usually keeps his place the next week. His
          next-game projections use it too, until he has played more than five AFL games.
        </p>
        <p>
          Players coming back score a little less than usual: in their first game of the season, after a long absence
          (three or more of their club&apos;s games missed, for their first two games back), and slightly after a bye
          or a game or two missed. Each projected game allows for the chance that a player is coming back into it.
        </p>
      </Section>

      <Section id="hundred" title="The chance of averaging 100">
        <p>
          The 100+ % column on the season rankings is how often a player averages 100 or more across those 2,000
          simulated seasons, counting only the runs where he plays at least 10 games.
        </p>
        <p>
          A projected average is the middle of what could happen, not a promise: a player projected at 98 might average
          90 or 106. So more players usually average 100 than are projected to. From 2021 to 2026, 21 to 30 players did it each season.
          Many players are projected just under 100, and some of them will have a better year than expected, but
          nobody can say in advance which ones. The chances allow for that; the projected averages can&apos;t.
          Add up everyone&apos;s chances and you get how many players we expect to reach 100.
        </p>
        <p>
          Before the 2022 to 2026 seasons, in backtest, the chances added up to 121 seasons of 100 or more, and 127
          happened. Of the players given a 40 to 60% chance, 56% did it; of those given 60 to 80%, 71% did.
        </p>
      </Section>

      <Section id="tested" title="How it was tested">
        <p>
          The next-game model was fitted on 2012 to 2021 and then tested on 2022 to 2026, seasons it had not
          seen. These are backtest results. Across 49,160 player games, its average miss was 16.4 points, against
          17.3 for a simple recent-average baseline. Its 10th to 90th percentile ranges held the real score 80% of
          the time, as they aim to (79 to 83% at every level of projected score). The ranges were first simulated
          and held 76%, too narrow for middle-of-the-road players; they were refitted on 2015 to 2021 and checked
          on 2019 and 2021 before this test. These figures include the three steps described above: the season
          model, the new-player model and following this season&apos;s scores. They changed the average miss very little
          overall, but for players in their first six AFL games it fell from 15.9 to 15.3 points. All three were settled after seeing some results from these seasons, so the real gain
          may be a little smaller.
        </p>
        <p>
          Allowing for teammates was tested the same way before it was added. For rucks it lowered the average miss
          from 17.6 to 17.2 points over 2,838 games, and it was better in all five seasons. Rucks are still projected
          about 5 points too low when their partner is out and 4 too high when he comes back; before, it was 11 and 8.
          For everyone else the gain was very small.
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
          The projected season average beat the simple projection at every stage, by 0.9 to 1.7 points. Before the
          season, the model&apos;s top 50 included on average 32 of the real top 50.
        </p>
        <p>
          The second model was designed on 2018 to 2021 and then scored on 2022 to 2026. Before a season it lowered the
          average miss for the top 200 players from 9.7 to 9.4 points, and it helped in all five seasons. After the first
          few rounds it makes almost no difference. The extra share for top players is less certain: it helped in three
          of the five seasons.
        </p>
        <p>
          The model for new players had its settings chosen on 2018, 2019 and 2021 and was scored once on 2022 to 2026
          (state league and under-18 scores on 2023 to 2026). Before a season, with practice matches played, it lowered
          the average miss on these players&apos; averages from 15.4 to 10.0 points, and on their games from 4.8 to 3.6.
          They had been projected 11.7 points too high on average; now it is 2.4. The model was designed after looking at
          those same seasons, so the real gain may be a little smaller.
        </p>
        <p>
          Following this season&apos;s scores was tested the same way. It lowered the average miss on season averages from 8.9 to 8.7
          points for players with a game that season, and it helped in all five seasons, though barely in 2026. For the next game the
          gain was tiny, 0.02 points. The chance of playing for a new player the week after his first game of the season went from
          47% to 72%, and 75% of them played. The ideas came from looking at some of these seasons, so expect a little less.
        </p>
      </Section>

      <Section id="weak-spots" title="Where it falls short">
        <p>
          How many games a player will play is only a little better than the simple projection: 2.35 games off
          against 2.43 overall and 4.70 against 5.13 before the season, but slightly worse mid-season (2.35 against
          2.30). Injuries and selection are hard to see from results alone;
          the injury list helps most once a player is on it.
        </p>
        <p>
          High draft picks who are playing every week are given too few games for the rest of the season. Their chances
          of playing in 2018, 2019 and 2021 came out 6 to 17 percentage points too low, depending on how far ahead the
          game was, and about 3 points too low on average from 2022 to 2026. Part of that comes from how we now treat
          players who have just been picked, which helps new players overall. A fix we tried didn&apos;t pass its test.
        </p>
        <p>
          Season-total ranges were far too narrow before the games-played nudge (38% of real totals inside before the
          season); they now hold 81 to 84%. Season average ranges sit a little under target (77 to 78%), while
          next-game ranges now hold 80%. This replay is the eighth look at 2022 to 2026, after
          averages were made to follow this season&apos;s scores; the earlier ones are in the project&apos;s records.
        </p>
        <p>
          2025 was the weakest season against the simple projection (9.3 points off against 10.3). The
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

      <Section id="pre-draft-list" title="Your pre-draft list">
        <p>
          <strong>What it is.</strong>{" "}
          A page for ranking players your own way before the draft. It is saved in this browser, one list per
          season, so it needs no account and nothing is sent to the site. Drag a player to a new place (by mouse, or
          press and hold on a phone), or type a rank in his box. Add tier breaks where you see a drop, and start from the
          model&apos;s order, the mock draft&apos;s market rank or a platform&apos;s ADP. Export the list as a CSV, and import that file again to
          bring the list back, here or in another browser.
        </p>
        <p>
          <strong>Hot and cold.</strong>{" "}
          Mark the players you like more with a flame and the ones you like less with a snowflake. Point at a row to find
          both; on a phone, hold the player and let go. The marks are only notes: your order, your tiers and our
          projections stay as they are. They show in draft mode too when you draft from My list.
        </p>
        <p>
          <strong>In draft mode.</strong>{" "}
          Choose My list under Rankings and the board follows your order and your tiers, and the best available for
          each open slot is the first player in your list who fits. The numbers beside each player (average, VORP)
          stay the model&apos;s, so you can see where your list and the model disagree.
        </p>
        <p>
          <strong>ADP.</strong>{" "}
          ADP is the average draft position on a platform, lower meaning picked earlier. It shows beside each player
          once AFL Fantasy, Keeper Fantasy or Slyder Fantasy publish it for the season, and until then the list says so.
        </p>
      </Section>

      <Section id="mock-draft" title="Mock draft">
        <p>
          <strong>Who the computer teams pick.</strong>{" "}
          They work from a market order: two public fantasy rankings, counted equally, nudged a little by our own projected
          averages. Where our projection is a long way from those rankings, only the rankings count. It is meant to look like the order people really draft in, which isn&apos;t always the order we would.
          Once a fantasy platform publishes average draft positions, you can have them draft by those instead.
        </p>
        <p>
          <strong>Why no two drafts are the same.</strong>{" "}
          Before the first pick every computer team gets its own opinion of every player, close to the market order at the
          top and looser further down, and a slight liking for some positions over others. Each then takes the best player
          left on its own list, as long as it can still finish with every starting spot filled and a mix of positions on
          the interchange. Computer teams rarely take a spare ruck.
        </p>
        <p>
          <strong>The results.</strong>{" "}
          Each team is scored on its best starting side by our own projections, so a team picked from our rankings will
          tend to look good. Treat the table as a guide to where your side is thin, not as a prediction of your league.
        </p>
      </Section>

      <Section id="trends" title="Player trends">
        <p>
          <strong>What is measured.</strong>{" "}
          For each player, how his last few games compare with his season average: fantasy points, time on ground
          (TOG), and role (share of centre bounce attendances, share of kick-ins, share of hitouts). CBA and kick-in
          figures exist only from 2021.
        </p>
        <p>
          <strong>Why five games.</strong>{" "}
          I checked how well the last 3, 5 and 8 games predict the next 5, by the correlation between &quot;last N
          minus season average&quot; and &quot;next 5 minus season average&quot; (players with 11 or more games so
          far). For 2015 to 2021, points scored 0.079, 0.088 and 0.070 for 3, 5 and 8 games, and TOG 0.103, 0.107
          and 0.091. For 2021 to 2023, points scored 0.073, 0.079 and 0.067, CBA share 0.409, 0.379 and 0.310, and
          kick-ins 0.358, 0.360 and 0.284. Five is best for points and TOG and within noise for role.
        </p>
        <p>
          <strong>Streaks fade, roles stick.</strong>{" "}
          The top 20 risers each week by points kept only about 9% of their gap over the next 5 games in 2015 to 2021
          (about 19% in 2021 to 2023), and fallers bounced back. Role changes last: CBA share risers kept about 50 to
          60% of the change and fallers 40 to 55%; kick-ins 30 to 35% and 40 to 55%. TOG risers kept about 40%, and
          one low-TOG game is usually a one-off.
        </p>
        <p>
          <strong>Who is listed, and when it is reliable.</strong>{" "}
          A player is listed from his 3rd game of the season, with season time on ground of at least 50%. Until he has
          played N + 3 games (N is the window), the season average also includes his most recent games from last season, enough to
          make up that many, and the page says so in an &quot;Early season&quot; note. A new player has none to
          add. The numbers are most meaningful once players have about 8 games; early in the season a change can
          just be a few unusual games. A player who missed his club&apos;s latest game stays listed, with &quot;Last
          played Round 7&quot; under his name, until he has missed three. Players on the injury list are left out.
        </p>
        <p>
          <strong>Percentage points.</strong>{" "}
          Shares and time on ground are shown as percentages, and a change in them is in percentage points: 37% to
          64% is +27 percentage points, not +27%. The &quot;Change (% points)&quot; header says so. Fantasy points are
          just points.
        </p>
        <p>
          <strong>Usual swing.</strong>{" "}
          To compare unlike measures, each change is also measured in multiples of that measure&apos;s usual swing
          (the standard deviation of such changes in 2021 to 2023). For CBA, kick-in and hitout share, that is
          worked out only among players who do the job (more than 5% in his season or last N games), so a
          player picking up ruck work doesn&apos;t look more unusual than he is. Points and TOG use every player.
        </p>
        <p>
          <strong>The lasting-impact model.</strong>{" "}
          It is a Ridge model on the gaps that estimates how much of a player&apos;s change will last, in fantasy
          points per game over the next 5 games. I developed it on 2021 to 2023 with walk-forward folds for 2022
          and 2023. It had to beat both &quot;nothing changes&quot; and &quot;a share of the points gap&quot; by at
          least two standard errors, measured per player-season because neighbouring rounds&apos; targets overlap. My
          first try, which listed players only from their (N + 3)th game, failed (it beat nothing changing by 0.107,
          z −1.6, and the points gap by 0.136, z −2.4). After the change to start from the 3rd game it passed: 12,419
          rows from 984 player-seasons, better than nothing changing by 0.236 points (SE 0.081, z −2.91) and than
          the points gap by 0.169 (SE 0.069, z −2.47).
        </p>
        <p>
          <strong>The holdout.</strong>{" "}
          Only then did I score 2024 to 2026, once (19,605 rows). Mean absolute error was 9.598 points, against
          9.897 for nothing changes and 9.900 for the points gap (z −5.27 and −6.73), and windows 3 and 8 also beat both.
          Among each week&apos;s top 20 risers, the next 5 games averaged +10.0 points above the season average with the
          model&apos;s pick, against +4.8 for picking by the points gap. So the model is used in-season. Before round 1
          the model isn&apos;t used, and the list ranks by size of change.
        </p>
        <p>
          <strong>Biggest movers.</strong>{" "}
          The list ranks by lasting impact. One caution: the number includes the usual drift back toward typical
          scoring, and most of it, especially in mid-season, comes from that rather than from a change in role. A
          player simply averaging far above or below his normal level would otherwise fill the list. So a mover is
          listed only if his main driver is worth at least 1.0 fantasy points in the list&apos;s direction and he
          has missed at most one of his club&apos;s games since he last played. Players who don&apos;t qualify still show in the Points, Role
          and Stats views. The driver shown is the measure that contributes most (each change times how much the
          model leans on it), plus a second if it is at least half as big.
        </p>
        <p>
          <strong>Model agrees or doesn&apos;t.</strong>{" "}
          This notes whether the fantasy model&apos;s projected average sits on the trend&apos;s side of the
          player&apos;s season average.
        </p>
        <p>
          <strong>Pre-season.</strong>{" "}
          Before round 1 the page compares last season&apos;s final N games with last season&apos;s average
          (&quot;How they finished 2026&quot;). Backtest rows cover 2021 to 2026, every round, with pre-season rows
          from 2022. The 2021 to 2023 rows overlap the data used to set the swing sizes and fit the model, so they
          are not an honest test.
        </p>
      </Section>

      <Section id="dpp-watch" title="DPP watch">
        <p>
          <strong>What is shown.</strong>{" "}
          Players whose role over their last few games (3, 5 or 8; 5 to start with) isn&apos;t one of their AFL Fantasy positions. They are the likeliest to gain
          a position (DPP, or TPP for a third) when AFL Fantasy updates them, usually after rounds 5, 11 and 17. Targets
          play a role that usually scores more, such as a forward playing inside midfield; Be careful is everyone else.
          A player listed at two positions is compared with the better-scoring one. Each
          score sits beside the average of everyone listed at that position. Players on the injury list are left out, and
          so is anyone who has missed his club&apos;s last three games. Seasons start in 2022.
        </p>
        <p>
          <strong>How a role is judged.</strong>{" "}
          Two ways: the position he was named in for more than half of those games, and his stats. At least 30% of
          his club&apos;s ruck contests means ruck, and at least 35% of its centre bounces inside midfield. Below that, taking
          10% or more of its kick-ins means defence, even if he is named in the midfield. Otherwise
          plenty of intercepts and spoils with few shots at goal means defence, the reverse means forward, and
          neither means outside midfield, which also needs the team sheet to say midfield. Agreement makes a call Strong,
          and so does 55% or more of the centre bounces on its own, because many new midfielders are still named on the
          bench. Games with under half the
          time on the ground are left out.
        </p>
        <p>
          <strong>Which roles score more.</strong>{" "}
          Judged on the same players in both roles in one season (2021 to 2026), since better players fill some roles. A
          move from outside midfield to defence added about 3 points a game, while one from inside midfield to defence
          cost about 6, so a listed midfielder is compared with the kind of midfielder he was. Outside to inside
          midfield added about 10. These are averages: about 1 in 4 inside midfielders scored better in defence.
        </p>
        <p>
          <strong>How far to trust it.</strong>{" "}
          AFL Fantasy adds positions during the season based on where players have played. Across its 15 updates from
          2022 to 2026, using the last 5 games, 62% of the players rated Strong just before an update were given that position in it, and 38%
          of those rated Possible. The last 3 games spot a change sooner but are right less often (57% and 30%); the last
          8 are right a little more often (66% and 43%) but flag far fewer. Some rules were settled on those same seasons, so expect slightly less from new ones.
          Outside midfield was the least certain Strong call (50%). It also misses some: 45% of the positions AFL
          Fantasy added were flagged beforehand (50% with the last 3 games, 30% with the last 8).
        </p>
        <p>
          <strong>Possible reasons.</strong>{" "}
          A new role often follows a gap in the side. If a teammate who used to do the job is out (injured, not picked or
          gone from the club) and the player has clearly done more of it since, the page names him. It only looks at jobs
          the stats measure: centre bounces, ruck contests and kick-ins. When someone who did the job went out, flagged
          players took on clearly more of it 86%, 84% and 49% of the time; when the missing teammate didn&apos;t do it,
          74%, 68% and 34%. So it is a clue, not proof. Most clubs have a defender and a forward out every week, so for
          those roles (kick-ins aside) the page says there is no clear reason.
        </p>
        <p>
          <strong>Swapped roles.</strong>{" "}
          Sometimes two players trade places: one goes from attack to the midfield while a teammate goes the other way.
          The page says so for moves to inside midfield and defence, comparing the club&apos;s last five games with the ten
          before. When a flagged player made one of those moves, a teammate had made the opposite one 17% (midfield) and 20%
          (defence) of the time, against 8% at other clubs in the same round. For forwards and rucks it was no more than
          chance, so they are left out, as are moves to or from outside midfield, the hardest role to judge.
        </p>
        <p>
          <strong>When he comes back.</strong>{" "}
          Extra ruck and kick-in work shrinks by about half or more once the teammate returns (ruck contests from 27 to
          10 percentage points above before, kick-ins from 21 to 11). Extra centre bounces mostly stay (30 to 27).
        </p>
        <p>
          <strong>Position updates.</strong>{" "}
          The page&apos;s second view lists every position AFL Fantasy added in a season beside our call. Strong and
          Possible are what the watch list said just before the update. Earlier means it flagged him for that position
          since the previous update but no longer did by then, so it doesn&apos;t count as a hit. Players with no AFL
          Fantasy position before the update couldn&apos;t be flagged and aren&apos;t counted.
        </p>
        <p>
          <strong>Pre-season.</strong>{" "}
          Before round 1 the page sets how players finished last season against their new positions. A new coach, club
          or team-mate can change a role over summer.
        </p>
      </Section>

      <Section id="with-without" title="With / without">
        <p>
          <strong>What is shown.</strong>{" "}
          Who benefits takes a missing player and compares every teammate&apos;s games with and without him: AFL Fantasy
          points, and shares of the club&apos;s centre bounces, kick-ins and ruck contests. One player turns it around: his
          games with and without each teammate. Only home-and-away games for the same club count, from the missing
          player&apos;s first one in the seasons chosen, and a game with under half the time on the ground counts as missed. A
          comparison needs at least 3 games together and 2 apart.
        </p>
        <p>
          <strong>Likely to last.</strong>{" "}
          Most of a points difference isn&apos;t down to the absence: a teammate who has simply improved shows one too. We
          compared what players did next in games the teammate missed and games he played (2022 to 2026). After 4 to 6 games
          apart, about 16% of a points difference was really the absence, against about half of a change in centre bounces
          or kick-ins. Even after 13 or more it was about 28% for points. So Likely to last shrinks the difference, and
          more so with fewer games apart. A change in centre bounces or kick-ins tells you more. We haven&apos;t tested
          ruck contests this way.
        </p>
        <p>
          <strong>Which look back.</strong>{" "}
          This season and last held up better than going back further. This season alone was level with it for points and
          better for centre bounces and kick-ins, but it has far fewer comparisons, so try it later in a season. None of this feeds the projections: the
          next-game model has its own allowance for missing ruckmen and midfielders.
        </p>
      </Section>

      <Section id="bye-planner" title="Bye planner">
        <p>
          <strong>What is shown.</strong>{" "}
          The clubs with no game in each home-and-away round, and how many of the 100 players with the highest projected
          average are at those clubs. Positions are AFL Fantasy&apos;s, and a player with two counts in both. It
          doesn&apos;t allow for injuries.
        </p>
        <p>
          <strong>Earlier seasons.</strong>{" "}
          These go back to 2022 and use that year&apos;s pre-season projection and positions, so they show what you would have had
          to go on at the draft. The latest season uses our latest projection. Missing the Opening Round isn&apos;t
          counted as a bye.
        </p>
        <p>
          <strong>On the other fantasy pages.</strong>{" "}
          Byes can be switched on for the season rankings, draft mode, the pre-draft list and the mock draft, and show only
          the ones still to come. The rankings for a round list the best players off that week. They are for you to weigh up: the
          order, the tiers and the computer teams&apos; picks take no account of which week a bye falls in.
        </p>
        <p>
          <strong>&ldquo;1 short&rdquo; in the mock draft.</strong>{" "}
          It means that with everyone on that bye out, the rest of the team would leave one starting spot empty. It counts
          players who can cover more than one position, and starts once you have enough players for a full side. A ruck
          with no backup isn&apos;t counted, because most teams carry only one.
        </p>
      </Section>

      <Section id="classic" title="Classic prices">
        <p>
          <strong>What is shown.</strong>{" "}
          Every player&apos;s price in AFL Fantasy Classic, the salary cap game, beside what we project for him. The
          prices are AFL Fantasy&apos;s. Everything else on the page is our own working, and none of it is AFL
          Fantasy&apos;s projections or breakevens.
        </p>
        <p>
          <strong>Priced at and Value.</strong>{" "}
          A price stands for an average: divide it by how many dollars one point is worth, known as the magic number.
          Value is our projected average less that. It says nothing about how often he plays, so read it beside Games.
          Many of the biggest values are cheap players we expect to play only a few games, and those are also the
          averages we are least sure of.
        </p>
        <p>
          <strong>How a price moves.</strong>{" "}
          AFL Fantasy doesn&apos;t publish its formula, so we worked it out from every price and score of 2025. After
          each game a price moves a quarter of the way towards what his last five scores are worth, with the latest
          counted most. A player who doesn&apos;t play keeps his price. Given each round&apos;s real magic number, the
          formula is typically within about $330.
        </p>
        <p>
          <strong>The magic number.</strong>{" "}
          It changes each round so that prices as a whole don&apos;t grow. When cheap players score well, they take
          money from everyone else, and it usually falls early in a season. So a player who scores exactly what he was
          priced at can still lose value. Our breakevens allow for that: they use the magic number of the last round
          played, or our projected one before Round 1.
        </p>
        <p>
          <strong>Projected prices.</strong>{" "}
          These put the same simulated seasons as the rankings through the formula. They are a rough guide. We tested
          them on 2025, the only season we have every price for and the one the formula came from, starting before its
          first game. Among players whose price had moved, they were about 15% closer than assuming no change, both after
          Round 6 and after Round 12, and 77% of prices landed inside the range, which is meant to hold 80%.
        </p>
        <p>
          <strong>What didn&apos;t pass.</strong>{" "}
          In the same test, breakevens based on a magic number projected for the whole season were too far out after
          Round 5, which is why they use the last real one. We haven&apos;t tested that change on a second season.
          Every round of 2027 is checked against the real prices, and if the formula stops matching them, the page
          shows prices and averages only.
        </p>
      </Section>

      <Section id="classic-squad" title="Classic squad">
        <p>
          <strong>What it does.</strong>{" "}
          It picks the best 30 players we can find under the AFL Fantasy Classic salary cap, or helps you with a squad
          of your own. The prices and the rules are AFL Fantasy&apos;s. The projections are ours.
        </p>
        <p>
          <strong>What it looks for.</strong>{" "}
          Three things, all counted in points. The first is points on field over the rounds left, with the captain
          counted twice and later rounds counted a little less, because you may have traded a player by then. The
          second is cover from the interchange: a bench player is worth what he should score when someone in front of
          him misses. The third is money: a player whose price should rise helps you buy points later. For the most
          expensive players, those priced at 85 or more, only a quarter of the price change counts, because people
          rarely sell them.
        </p>
        <p>
          <strong>The three settings.</strong>{" "}
          Fast start ignores money and goes for points alone. Balanced counts money at what we think it will buy.
          Build value counts it four times as much, so it gives up some points now for a squad that should be worth
          more after the next six rounds, by our projections.
        </p>
        <p>
          <strong>Round by round.</strong>{" "}
          The arrows over the squad step through the rounds left. The big number on each player is what he should
          score in that round if he plays. The squad&apos;s points for the round do count the chance that players miss. The
          stat at the lower right starts as the share of AFL Fantasy teams that own him, and you can change it to
          his chance of playing, his average, his breakeven and others. Beside his price is how far we expect it to move by the end of
          that round, up to six rounds ahead, or how far it really moved after the last one. We choose the best captain and
          vice-captain for every round, and you can choose your own by opening a player. The purple outlines are
          the emergencies, one for each line: the best of the interchange for that round, unless you open
          another player and choose him.
        </p>
        <p>
          <strong>When team sheets are out.</strong>{" "}
          A club&apos;s team sheet changes its players&apos; chances for that round and for the weeks after it. In past seasons, a
          regular who was left out played the next week only 35% of the time. We used to still say 75% until the round was
          over, and now we say 33%. Past team sheets aren&apos;t stored, so we tested this on who played.
        </p>
        <p>
          <strong>Looking back.</strong>{" "}
          Step back to a round that has been played and you see what the squad scored beside what we projected just
          before the games, with the season&apos;s total. As in AFL Fantasy, a player who missed is covered from the
          interchange, and the vice-captain counts twice if the captain missed. If a player on the field got under 50%
          time on ground, his line&apos;s emergency comes on for him when he scored more, and it is the emergency&apos;s
          score that counts. A captain under 50% gives the double to the vice-captain in the same way. The squad is the last one you had open
          in this browser before the round started. If there isn&apos;t one, we use the squad on show now, so treat
          those points as a guide.
        </p>
        <p>
          <strong>Toss-ups.</strong>{" "}
          A player with the two-arrows mark is a toss-up: someone else could come straight in for him and leave the squad less than 5
          points a round worse off, counting money. Our projections can easily miss by more than that, so treat those picks as your
          call.
        </p>
        <p>
          <strong>Your squad and your numbers.</strong>{" "}
          You can lock players in our squad, have it built around someone we left out, or rule players out of it. Or
          build your own and get suggested swaps. If you disagree with a player&apos;s average or his chance of
          playing, type in yours: his points and his projected price follow. Your squad is saved in your browser only.
        </p>
        <p>
          <strong>What it doesn&apos;t do.</strong>{" "}
          It picks one squad and doesn&apos;t trade it: for your own team, see{" "}
          <Link href="#classic-trades" className="font-semibold underline">weekly trades</Link>. It shows how many AFL Fantasy teams own a player, but doesn&apos;t use that
          to pick him: being popular doesn&apos;t score points. It also gives no extra credit for a player
          with two positions, though he makes trades easier. The rookies are the least certain part. We know little
          about them before they play, and those picks can change once the practice matches are played.
        </p>
        <p>
          <strong>How it was tested.</strong>{" "}
          We picked a squad before each season from 2022 to 2026 and played it out on the real scores, making each
          week&apos;s trades by one fixed rule. Balanced averaged about 47,000 points a season. Picking on last
          season&apos;s averages, then the season&apos;s own as it went, with the same trading rule, made 37,600. Adding our chances of playing to those
          averages made 45,100, so most of the gain is knowing who will play. Balanced beat both in all five seasons.
          Counting money did better than points alone in only three of the five, so the evidence for it is weak.
        </p>
        <p>
          <strong>What wasn&apos;t tested.</strong>{" "}
          Build value itself. The nearest setting we tried counted money twice as much as Balanced does, and it scored
          fewer points. We have also added a last step since the test, which makes any further change our own figures
          favour. It changes a couple of players. The projections themselves have changed a little
          since then too, now that they follow this season&apos;s scores.
        </p>
        <p>
          <strong>Read those totals with care.</strong>{" "}
          They flatter us, because our projections were partly built on the same seasons. Starting prices were real,
          but we had real prices during the season only for 2025 and rebuilt the rest with our formula. Five seasons
          can show that the approach is sensible, not that it finds the best squad.
        </p>
      </Section>

      <Section id="classic-trades" title="Classic weekly trades">
        <p>
          <strong>What it does.</strong>{" "}
          From Round 2 it suggests who to trade out and in. Put your team in on the Classic squad page, enter the money
          you have left, and press &ldquo;Set as my team&rdquo;. It is saved in your browser only, so after you make
          your trades in AFL Fantasy, make the same ones here. When a new round starts, the team as you left it becomes
          the one your trades are counted from.
        </p>
        <p>
          <strong>Trades left and the bank.</strong>{" "}
          AFL Fantasy gives you two trades a round, and three in Rounds 11 to 15, when clubs have byes. Trades you
          don&apos;t use are lost at the end of the round. If our count differs from yours, change it with the plus and
          minus buttons. The bank is the money you have left. What you can spend is the bank plus the price of whoever
          you trade out, so the starting salary cap no longer matters. When a trade says it adds squad value, that
          includes the bank.
        </p>
        <p>
          <strong>How trades are chosen.</strong>{" "}
          In the same way as our squad: points on field over the rounds left, cover from the interchange, and money,
          counted by the strategy you choose. It looks for the best set of trades together, because selling one player
          can pay for another, then shows the best set with one trade fewer and a few others. When nothing helps, it says to
          hold. Keep a player and he is never traded out. Press &ldquo;Not him&rdquo; and he is never brought in.
        </p>
        <p>
          <strong>How it was tested.</strong>{" "}
          We played out 2022 to 2026 on the real scores, from four different starting squads each year, trading every
          round. Our trades averaged about 48,300 points a season. The simple trading rule from the squad test above, given
          the same team news, made 47,500. Ours did better in all five seasons. Some of that gain comes from
          projections that follow the season&apos;s scores, which the simple rule didn&apos;t have.
        </p>
        <p>
          <strong>Read that with care.</strong>{" "}
          The test knew exactly who would play each round, which you won&apos;t, and these seasons have been used many
          times to build our models. 2027 is the real test.
        </p>
        <p>
          <strong>What it doesn&apos;t do.</strong>{" "}
          It doesn&apos;t plan trades several rounds ahead, such as setting up for the byes. It looks at this
          round&apos;s trades and what they are worth over the rest of the season. Many sets of trades come out nearly level,
          closer than the error in our projections, so treat the first one as a suggestion.
        </p>
      </Section>

      <Section id="loophole" title="The vice-captain loophole">
        <p>
          <strong>How it works.</strong>{" "}
          Your captain&apos;s score counts twice. If he doesn&apos;t play, your vice-captain&apos;s counts twice instead.
          So choose a vice-captain who plays early in the round and a captain who plays later. If the vice-captain scores
          well, make someone who isn&apos;t playing your captain, and the good score is doubled. If he doesn&apos;t, leave your
          captain as he is.
        </p>
        <p>
          <strong>What you need.</strong>{" "}
          A player in your squad who certainly isn&apos;t playing: his club has a bye, or its team sheet is out without
          him. You also have to make the change after your vice-captain&apos;s game ends and before your captain&apos;s
          starts. Once a player&apos;s own club has started its game, you can&apos;t make him captain. A team sheet&apos;s
          emergencies can still be called up late, so check he hasn&apos;t been before you use one.
        </p>
        <p>
          <strong>What we suggest.</strong>{" "}
          The pair that adds the most on average, and the score to keep. That score is what we expect from your
          captain, allowing for the chance that he misses. We only mention a loophole worth more than 2 points.
          The gain isn&apos;t in the squad&apos;s projected points.
        </p>
        <p>
          <strong>Looking back.</strong>{" "}
          We can&apos;t see a captain you change during a round, so when you step back to that round here, its points use the
          captains you had before it started.
        </p>
      </Section>

      <Section id="fantasy-data" title="Fantasy data">
        <p>
          <strong>What is shown.</strong>{" "}
          Each player&apos;s AFL Fantasy points, centre bounce attendances (CBAs), kick-ins and ruck contests in every home-and-away game
          from 2021, including the Opening Round. Finals are left out. The figures are the AFL&apos;s own match stats.
        </p>
        <p>
          <strong>How shares are worked out.</strong>{" "}
          A club sends four players to each centre bounce, so a player&apos;s CBA share is his attendances divided by
          his club&apos;s total attendances over four: the share of his club&apos;s centre bounces he was at. Ruck
          contest share is his ruck contests divided by his club&apos;s total, and kick-in share his kick-ins divided by
          his club&apos;s kick-ins. His fantasy share is his fantasy points divided by his club&apos;s total for the
          game. The season figure is the average of
          his per-game shares in the games he played. Play-on % is his kick-ins played on from the square divided by
          his kick-ins, and hitout % (HO%) his hitouts divided by his ruck contests.
        </p>
        <p>
          <strong>Marks in the grid.</strong>{" "}
          B is a bye for his club, and an empty square is a game his club played without him. A traded player is
          listed at his latest club, and each game&apos;s share uses the club he played for that week.
        </p>
      </Section>

      <Section id="defence-vs-position" title="Defence vs position">
        <p>
          <strong>What is shown.</strong>{" "}
          How players score in AFL Fantasy against each club, overall and as defenders, midfielders, rucks and
          forwards. &ldquo;vs average&rdquo; is how far above or below their own usual scores they finish: +5 means
          players score 5 more than usual against that club, so it is a good match-up. &ldquo;Points&rdquo; is the
          plain average score. It covers home-and-away games from 2021 and updates after each round.
        </p>
        <p>
          <strong>A player&apos;s usual score.</strong>{" "}
          His average over his other games that season. Until he has five others, his latest games of the season before
          make up the five (never 2020, when quarters were shorter), and with fewer than three games to compare with he
          is left out of the comparison. Games where he was on the ground for under half the time are left out.
        </p>
        <p>
          <strong>Positions.</strong>{" "}
          Where the player was named on that game&apos;s team sheet (defence, midfield, ruck or forward), not his AFL
          Fantasy positions, which often lag where he plays: a player AFL Fantasy lists as a forward but named in the
          centre counts as a midfielder. About one in five are named on the bench; they count where they were last
          named on the field. One exception: a player who took 10% or more of his club&apos;s kick-ins that game counts as a
          defender wherever he was named, unless he was also a regular at the centre bounces (35% or more) or in the
          ruck. Team sheets aren&apos;t exact, so some players will have spent the game elsewhere.
        </p>
        <p>
          <strong>Read it with care.</strong>{" "}
          A single round is a handful of players, and clubs usually face only one or two rucks a game, so round figures
          and ruck figures move around the most. This table describes what has happened; the projections don&apos;t use it.
        </p>
      </Section>

      <Section id="wet-weather" title="Wet weather">
        <p>
          Rain changes what players do more than how many points get scored. In 2012 to 2021, games with 15mm or more of
          rain at the ground had about 25% fewer marks, 16% fewer goals and 10% fewer handballs than an average game, and
          22% more tackles. So the This round view tags a game &ldquo;Wet&rdquo; when 5mm or more of rain is forecast at
          the ground that day (Docklands has a roof, so never), and adjusts each player&apos;s score in it by his own mix
          of stats: a marking forward drops, a tackling midfielder rises. The model&apos;s own figure is still in each
          score&apos;s tooltip, and the season rankings aren&apos;t adjusted.
        </p>
        <p>
          The adjustment was fitted on 2012 to 2021 and tested on the 2022 to 2026 projections as they stood
          before the models for season averages and new players were added, using the rain that fell: in the 113 wet games it lowered the average miss from 16.01 to 15.89 points. Part of that comes
          from those seasons&apos; projections running a little high everywhere; giving dry games the same adjustment
          helps about a third as much, so most of the gain is the rain. Forecasts come from Open-Meteo and are only
          as good as the forecast: rain a few days out is uncertain, and the tag updates as the game gets closer.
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
