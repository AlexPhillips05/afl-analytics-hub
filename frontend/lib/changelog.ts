/**
 * The site's changelog (/about/changelog), newest first: new features and model changes only (developer's call: no small
 * improvements, fixes or ideas tested and left out). `date` is the day it was merged. Give a model change its measured
 * effect. Nothing here may name the outside lists behind the mock draft's order.
 */
export type ChangeKind = "new" | "model";

export type Change = {
  kind: ChangeKind;
  title: string;
  text: string;
  link?: { href: string; label: string };
};

export type ChangeDay = { date: string; changes: Change[] };

export const CHANGE_KINDS: Record<ChangeKind, { label: string; meaning: string }> = {
  new: { label: "New Feature", meaning: "A new page or feature" },
  model: { label: "Model", meaning: "A change to how the numbers are worked out" },
};

/** The day the site opened to the public. */
export const SITE_LIVE = "2026-12-26";

export const CHANGELOG: ChangeDay[] = [
  {
    date: "2027-01-02",
    changes: [
      {
        kind: "new",
        title: "Weekly trades for your Classic squad",
        text: "Put in your own AFL Fantasy Classic team and, from Round 2, get suggested trades each round with the reason for "
          + "each one, the trades and money you have left, and when to use the vice-captain loophole. Played out on "
          + "2022 to 2026, our trades averaged about 48,300 points a season against 47,500 for a simple trading rule, "
          + "and did better in all five. Those seasons helped build our models, so 2027 is the real test.",
        link: { href: "/about/fantasy#classic-trades", label: "How trades are chosen" },
      },
      {
        kind: "new",
        title: "Classic squad",
        text: "The best 30 players we can find under the AFL Fantasy Classic salary cap, set out on a ground or as a "
          + "list. Choose between points now and money later, lock players in or rule them out, or build your own "
          + "squad with your own projections, captains, emergencies and suggested swaps, and step through the rounds to see each one's "
          + "projected points, or what you scored once it is played. In a test on 2022 to 2026 it averaged about 47,000 "
          + "points a season, against 37,600 for picking on last season's averages, or 45,100 with our chances of "
          + "playing added to them. Our projections were partly built on those seasons, so expect less.",
        link: { href: "/fantasy/classic", label: "Classic squad" },
      },
      {
        kind: "new",
        title: "Classic prices",
        text: "Every AFL Fantasy Classic price, the average it stands for and the average we project, with breakevens, "
          + "who owns him and where we think each price is heading. The projected prices are a rough guide: in a test on 2025 they "
          + "were about 15% closer than assuming a price stays put, among players whose price moved.",
        link: { href: "/fantasy/classic/prices", label: "Classic prices" },
      },
      {
        kind: "model",
        title: "Projections that follow the season",
        text: "Once a player has played this season, his projected average moves part of the way towards what he has averaged so "
          + "far. In backtest on 2022 to 2026 that cut the average miss from 8.9 to 8.7 points. New players who have just been "
          + "picked get a much fairer chance of playing the next week (72% after a first game, up from 47%; 75% did). In "
          + "Classic squad, a team sheet now changes a player's chances for the weeks after it too.",
        link: { href: "/about/fantasy#this-season", label: "How it works" },
      },
    ],
  },
  {
    date: "2027-01-01",
    changes: [
      {
        kind: "model",
        title: "Better projections for new players",
        text: "Players with five or fewer AFL games are now projected from their draft pick, age and position, and how "
          + "they went in the state leagues, the under-18s and practice matches, instead of all getting much the same number. "
          + "Before the 2022 to 2026 seasons, in backtest and once practice matches had been played, that cut the average "
          + "miss on their season averages from 15.4 to 10.0 points, and on their games from 4.8 to 3.6.",
        link: { href: "/about/fantasy#new-players", label: "How it works" },
      },
      {
        kind: "new",
        title: "Premiership chances",
        text: "The projected ladder now plays out the finals too, from the Wildcard round to the Grand Final, and gives every "
          + "club's chance of winning the flag. Season chances charts how each club's chances of making finals, the top 4, "
          + "the Grand Final and the flag moved after every round since 2022.",
        link: { href: "/about/ladder#finals-chances", label: "How it works" },
      },
      {
        kind: "new",
        title: "Where our tips differ from the bookmakers",
        text: "Open Bookmakers in the season record to see who was right, round by round, when the two tips were different.",
        link: { href: "/about#how-we-measure", label: "How we measure" },
      },
      {
        kind: "new",
        title: "Game of the round and upset watch",
        text: "The tips page marks each round's closest game between strong clubs, and games where a club well down the ladder "
          + "has a real chance.",
        link: { href: "/about#game-marks", label: "How they're picked" },
      },
      {
        kind: "new",
        title: "Glossary",
        text: "Every term on the site in plain English, from bits and MAE to VORP and CBA share.",
        link: { href: "/about/glossary", label: "Glossary" },
      },
      {
        kind: "new",
        title: "Predicted scores",
        text: "Each tip now has a predicted score to go with its margin. Open Working to see the range the margin should "
          + "land in 8 times in 10; over the 2022 to 2026 seasons, 82% of games did. Scores come down when rain is forecast. The tips and margins haven't changed.",
        link: { href: "/about#what-tips-mean", label: "How it works" },
      },
      {
        kind: "new",
        title: "Hot and cold players on the pre-draft list",
        text: "Mark the players you like more with a flame and the ones you like less with a snowflake. On a computer, point "
          + "at a row; on a phone, hold the player and let go. The marks show in draft mode when you draft from your own list.",
        link: { href: "/fantasy/list", label: "Pre-draft list" },
      },
    ],
  },
  {
    date: "2026-12-31",
    changes: [
      {
        kind: "new",
        title: "Chance of averaging 100",
        text: "The fantasy rankings show each player's chance of averaging 100 or more this season. Before the 2022 to "
          + "2026 seasons these chances added up to 121 players, and 127 did it.",
        link: { href: "/about/fantasy#hundred", label: "How it works" },
      },
      {
        kind: "model",
        title: "Fantasy: better season averages",
        text: "Projected season averages now also use a second model, which looks at how similar players went from one season "
          + "to the next and ignores games cut short by injury. It counts for more before the season and for top players. "
          + "Before the 2022 to 2026 seasons the average miss for the top 200 players fell from 9.7 to 9.4 points.",
        link: { href: "/about/fantasy#season", label: "How the season is projected" },
      },
      {
        kind: "model",
        title: "Fantasy: next-game projections closer to season averages",
        text: "A player's next-game projection now takes half of what the second model adds to or takes off his season "
          + "average, so the two sit closer early in a season. The gain is small: about 0.015 points a game over the first six "
          + "rounds of 2022 to 2026.",
        link: { href: "/about/fantasy#season", label: "How the season is projected" },
      },
      {
        kind: "model",
        title: "Fantasy: better chances of playing",
        text: "The chance of playing now counts how well a player scores and whether he finished last season in the side, "
          + "and each club's chances add up to 23 players. For players who averaged 95 or more over 20 or more games, the "
          + "chance of playing the first game was 84% and is now 91%; 90% of them played. Games projected before the 2022 to "
          + "2026 seasons were off by 5.06 on average, down from 5.15. Tips and the projected ladder use "
          + "these chances too, so some moved slightly.",
        link: { href: "/about/fantasy#season", label: "How the season is projected" },
      },
    ],
  },
  {
    date: "2026-12-30",
    changes: [
      {
        kind: "new",
        title: "Byes in the draft tools",
        text: "Show each player's bye on the rankings and your pre-draft list. The mock draft counts who you have off each "
          + "bye round, tells you when the rest can't fill a side, and gives every team's worst bye in the results.",
        link: { href: "/about/fantasy#bye-planner", label: "How it works" },
      },
      {
        kind: "new",
        title: "Bye planner",
        text: "Every club's bye, and which of the top 100 fantasy players miss each round, for every season from 2022.",
        link: { href: "/fantasy/byes", label: "Bye planner" },
      },
      {
        kind: "new",
        title: "Recent form and match-ups in This round",
        text: "The Players table shows each player's season average, his last 5, 3 and 1 games, his last 3 against this opponent and at this venue, and how his position scores against the opponent. They are there to read: the projections don't use them.",
        link: { href: "/fantasy?view=round", label: "This round" },
      },
    ],
  },
  {
    date: "2026-12-29",
    changes: [
      {
        kind: "new",
        title: "Mock draft",
        text: "Practise a snake draft against computer teams that each have their own opinion of the players, then compare every team's results.",
        link: { href: "/about/fantasy#mock-draft", label: "How the mock draft works" },
      },
    ],
  },
  {
    date: "2026-12-28",
    changes: [
      {
        kind: "model",
        title: "Fantasy: teammates in and out",
        text: "Next-game projections now allow for who else is named in the midfield, and ruckmen have a model of their own that also looks at the other rucks named. On 2022 to 2026 the average miss for ruckmen fell from 17.6 to 17.2 points.",
        link: { href: "/about/fantasy#next-game", label: "How the next game is projected" },
      },
      {
        kind: "new",
        title: "With / without",
        text: "How players score, and how their roles change, when a teammate is missing.",
        link: { href: "/fantasy/with-without", label: "With / without" },
      },
      {
        kind: "new",
        title: "DPP watch: position updates and reasons",
        text: "Every position AFL Fantasy added in a season beside what DPP watch had said, and a possible reason when a player's role changes.",
        link: { href: "/fantasy/dpp-watch?view=updates", label: "Position updates" },
      },
    ],
  },
  {
    date: "2026-12-27",
    changes: [
      {
        kind: "new",
        title: "DPP watch",
        text: "Players whose recent role isn't one of their AFL Fantasy positions, so they may gain a new one.",
        link: { href: "/fantasy/dpp-watch", label: "DPP watch" },
      },
      {
        kind: "new",
        title: "Defence vs position",
        text: "How defenders, midfielders, rucks and forwards score against each club, compared with their usual scores.",
        link: { href: "/fantasy/data?stat=dvp", label: "Defence vs position" },
      },
    ],
  },
  {
    date: SITE_LIVE,
    changes: [
      {
        kind: "new",
        title: "Behind the Posts goes live",
        text: "The site opened at behindtheposts.au. Tips and projections update themselves after each round, when teams are named and shortly before each game.",
      },
      {
        kind: "model",
        title: "Fantasy: wet weather",
        text: "This round's scores are adjusted when 5mm or more of rain is forecast at an open-air ground: fewer marks, more tackles. In wet games from 2022 to 2026 the average miss fell from 16.1 to 16.0 points. Tips don't use weather, as it made no difference to them.",
        link: { href: "/about/fantasy#wet-weather", label: "Wet weather" },
      },
      {
        kind: "model",
        title: "Past ladder projections allow for team selection",
        text: "Replays of 2022 to 2026 now use the lineups that could have been expected at the time, as the live ladder does.",
        link: { href: "/about/ladder#past-seasons", label: "Past seasons" },
      },
      {
        kind: "new",
        title: "Bookmakers' tips beside ours",
        text: "The bookmakers' record, and a note under any game where they tip the other club. They are for comparison only: the model never uses odds.",
      },
      {
        kind: "new",
        title: "Ladder movement",
        text: "Arrows show how many places each club has moved since the round before.",
        link: { href: "/ladder", label: "Ladder" },
      },
    ],
  },
  {
    date: "2026-12-24",
    changes: [
      {
        kind: "new",
        title: "Pre-draft list",
        text: "Put every player in your own order with tiers, then use the list in draft mode.",
        link: { href: "/fantasy/list", label: "Pre-draft list" },
      },
      {
        kind: "new",
        title: "Fantasy data",
        text: "Fantasy points, centre bounces, kick-ins and ruck contests for every player, round by round, from 2021.",
        link: { href: "/fantasy/data", label: "Fantasy data" },
      },
    ],
  },
  {
    date: "2026-12-23",
    changes: [
      {
        kind: "new",
        title: "Player trends",
        text: "Who is moving: recent games against the season average, with a model that estimates how much of a change will last.",
        link: { href: "/about/fantasy#trends", label: "How trends work" },
      },
      {
        kind: "model",
        title: "Fantasy: players returning from a break",
        text: "Projections are 2 to 3% lower for the first game of a season and for the first games back after missing some.",
      },
      {
        kind: "model",
        title: "Fantasy: more accurate score ranges",
        text: "The 10 to 90% range is now set from how far past projections missed. It held 80% of actual scores from 2022 to 2026, up from 76%; the target is 80%.",
      },
      {
        kind: "new",
        title: "Ladder, round by round",
        text: "Replay the projected ladder after any round from 2022, and sort it by any column.",
        link: { href: "/ladder", label: "Ladder" },
      },
    ],
  },
  {
    date: "2026-12-21",
    changes: [
      {
        kind: "new",
        title: "Fantasy draft mode",
        text: "Mark players as taken or yours on draft day, and values update for whoever is left. Rankings can be imported and exported as CSV files, and leagues can have FLEX places.",
        link: { href: "/fantasy?draft=1", label: "Draft mode" },
      },
    ],
  },
  {
    date: "2026-12-18",
    changes: [
      {
        kind: "model",
        title: "Tips allow for who's playing",
        text: "Each club's rating is adjusted for the players named, and each game lists the ins and outs that matter most. On 2022 to 2026 tipping rose from 70.3% to 70.8%, and the average margin miss fell from 26.0 to 25.8 points.",
        link: { href: "/about#lineups", label: "Who's playing" },
      },
    ],
  },
  {
    date: "2026-12-17",
    changes: [
      {
        kind: "model",
        title: "Fantasy: injuries and chance of playing",
        text: "Season projections use the AFL.com.au injury list and a better estimate of how many games each player will play. The range for season totals held 80% of actual totals from 2022 to 2026, up from 54%.",
        link: { href: "/about/fantasy#season", label: "How the season is projected" },
      },
    ],
  },
  {
    date: "2026-12-16",
    changes: [
      {
        kind: "new",
        title: "Fantasy page",
        text: "Draft rankings in tiers with likely ranges, league settings, a panel for every player and this round's projected scores.",
        link: { href: "/fantasy", label: "Fantasy" },
      },
    ],
  },
  {
    date: "2026-12-15",
    changes: [
      {
        kind: "model",
        title: "First fantasy models",
        text: "One model projects each player's next game and another the rest of his season. On 2022 to 2026 the next-game average miss was 16.5 points, against 17.3 for a weighted average of recent scores.",
        link: { href: "/about/fantasy#tested", label: "How they were tested" },
      },
    ],
  },
  {
    date: "2026-12-13",
    changes: [
      {
        kind: "new",
        title: "Brownlow page",
        text: "The count sheet: expected votes for each player in each round, the projected count and every game's likely vote-getters.",
        link: { href: "/brownlow", label: "Brownlow" },
      },
      {
        kind: "model",
        title: "Brownlow: expected totals corrected",
        text: "A player's expected total no longer drops below the votes he is already estimated to have.",
      },
    ],
  },
  {
    date: "2026-12-12",
    changes: [
      {
        kind: "model",
        title: "First Brownlow models",
        text: "One model estimates each game's 3, 2 and 1 votes, and a simulation plays out the rest of the count.",
        link: { href: "/about/brownlow", label: "How the count is estimated" },
      },
    ],
  },
  {
    date: "2026-12-11",
    changes: [
      {
        kind: "new",
        title: "Ratings page",
        text: "Every club's rating after each game of a season, from 2000.",
        link: { href: "/ratings", label: "Ratings" },
      },
    ],
  },
  {
    date: "2026-12-10",
    changes: [
      {
        kind: "new",
        title: "Projected ladder",
        text: "Where each club is likely to finish, from playing out the season 10,000 times.",
        link: { href: "/ladder", label: "Ladder" },
      },
      {
        kind: "model",
        title: "Ladder: less certain chances",
        text: "Each simulated season now allows for the model having misjudged each club. Before that, pre-season chances for the top clubs were too high.",
        link: { href: "/about/ladder#how-the-ladder-is-projected", label: "How the ladder is projected" },
      },
    ],
  },
  {
    date: "2026-12-09",
    changes: [
      {
        kind: "new",
        title: "Tips page",
        text: "The first version of the site: each round's tips, locked at the first bounce, with the working behind every one and a tested record for 2022 to 2026.",
        link: { href: "/", label: "Tips" },
      },
    ],
  },
  {
    date: "2026-11-18",
    changes: [
      {
        kind: "model",
        title: "Ratings tuned",
        text: "The rating settings were fitted to past seasons. On 2022 to 2026, which the fitting never saw, tipping rose from 69.1% to 70.3%.",
      },
    ],
  },
  {
    date: "2026-11-14",
    changes: [
      {
        kind: "model",
        title: "First tipping model",
        text: "A rating for every club, updated after each game since 2000, with an advantage for each club at each ground.",
        link: { href: "/about#ratings", label: "How ratings work" },
      },
    ],
  },
];

/** "30 December 2026" for a changelog day: a calendar date, so the same in every time zone. */
export function changelogDate(date: string): string {
  return new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00Z`));
}
