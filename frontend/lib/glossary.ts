/**
 * The site's terms in one place (/about/glossary), in plain English. Each group is in A to Z order; `link` goes to the
 * full explanation. A new term on a page belongs here too. Keep measured numbers out: they live in the linked sections.
 */
export type GlossaryTerm = { term: string; text: string; link?: { href: string; label: string } };
export type GlossaryGroup = { id: string; title: string; terms: GlossaryTerm[] };

const measure = { href: "/about#how-we-measure", label: "How we measure accuracy" };
const tips = { href: "/about#what-tips-mean", label: "What the tips mean" };
const ranks = { href: "/about/fantasy#rankings", label: "Tiers, VORP and league settings" };
const data = { href: "/about/fantasy#fantasy-data", label: "Fantasy data" };
const classic = { href: "/about/fantasy#classic", label: "Classic prices" };
const squad = { href: "/about/fantasy#classic-squad", label: "Classic squad" };
const trades = { href: "/about/fantasy#classic-trades", label: "Classic weekly trades" };

export const GLOSSARY: GlossaryGroup[] = [
  {
    id: "tips", title: "Tips and accuracy",
    terms: [
      { term: "Backtest", link: { href: "/about#backtest", label: "The backtest" },
        text: "Tips for past seasons, made as the model would have made them each week without seeing what came next." },
      { term: "Bits", link: measure,
        text: "A score for how good the win chances are. A 50% tip scores 0, a confident correct tip scores up to 1, and a "
          + "confident wrong tip goes below 0. Higher is better." },
      { term: "Bookmakers", link: measure,
        text: "The betting market's tip for the same game, from Squiggle's \"Punters\" consensus. Shown for comparison; the "
          + "model never uses odds." },
      { term: "Game of the round", link: { href: "/about#game-marks", label: "Game marks" },
        text: "The round's closest game between strong clubs." },
      { term: "Ins and outs", link: { href: "/about#lineups", label: "Who's playing" },
        text: "The biggest changes to a club's side since its last game, in Elo points." },
      { term: "Lineup adjustment", link: { href: "/about#lineups", label: "Who's playing" },
        text: "Elo points added or taken away because a club's side is stronger or weaker than the ones it has been fielding." },
      { term: "Locked", link: tips, text: "The game has started, so its tip can't change any more." },
      { term: "MAE", link: measure,
        text: "Mean absolute error: how far a prediction was from what happened, on average. For tips it is in points of "
          + "margin. Lower is better." },
      { term: "Margin range", link: tips, text: "The range a game's real margin should land in 8 times in 10." },
      { term: "Upset watch", link: { href: "/about#game-marks", label: "Game marks" },
        text: "A game where a club at least 5 places lower on the ladder has a 40% chance or better." },
      { term: "Win chance", link: tips,
        text: "How often a club would win this game if it were played many times. A 62% tip should come in about 62 times in 100." },
    ],
  },
  {
    id: "ladder", title: "Ladder and ratings",
    terms: [
      { term: "Elo", link: { href: "/about#ratings", label: "Ratings explained" },
        text: "A rating for each club that goes up when it does better than expected and down when it does worse. An average "
          + "club is 1500." },
      { term: "Finishing position %", link: { href: "/about/ladder#how-the-ladder-is-projected", label: "How the ladder is projected" },
        text: "How often a club finished in each place across the simulated seasons." },
      { term: "Flag", link: { href: "/about/ladder#finals-chances", label: "Finals chances" },
        text: "The premiership. The Flag column is a club's chance of winning it." },
      { term: "Percentage",
        text: "Points scored divided by points conceded, times 100. It splits clubs that are level on ladder points." },
      { term: "Proj Pts, Proj %, Proj W", link: { href: "/about/ladder#how-the-ladder-is-projected", label: "How the ladder is projected" },
        text: "The ladder points, percentage and wins a club is expected to finish the home-and-away season with." },
      { term: "Rating in points", link: { href: "/about#ratings", label: "Ratings explained" },
        text: "Elo turned into points: +13 means about 13 points better than an average club at a neutral ground." },
      { term: "Simulation", link: { href: "/about/ladder#how-the-ladder-is-projected", label: "How the ladder is projected" },
        text: "Playing out the rest of the season thousands of times, drawing each result from its win chance, and counting "
          + "what happens." },
      { term: "VAI", link: { href: "/about#inputs", label: "What goes into a rating" },
        text: "Venue Adjustment Index: the Elo points a club gains or loses for where a game is played. It counts playing at "
          + "home, playing in its own state and its own record at the ground." },
      { term: "Wildcard round", link: { href: "/about/ladder#finals-chances", label: "Finals chances" },
        text: "Since 2026, the week before the final eight: 7th plays 10th and 8th plays 9th." },
    ],
  },
  {
    id: "brownlow", title: "Brownlow",
    terms: [
      { term: "Coaches votes", link: { href: "/about/brownlow#how-votes-are-estimated", label: "How votes are estimated" },
        text: "Votes both coaches give after each game for the coaches' association award. One of the best clues to the "
          + "umpires' votes." },
      { term: "Diff", text: "A player's actual votes less the votes we expected, once the count is in." },
      { term: "Expected votes", link: { href: "/about/brownlow#how-votes-are-estimated", label: "How votes are estimated" },
        text: "A player's average votes from a game over every way the 3, 2 and 1 could fall. A 50% chance of the 3 votes alone "
          + "is worth 1.5." },
      { term: "Ineligible", link: { href: "/about/brownlow#how-the-season-is-projected", label: "How the season is projected" },
        text: "Suspended during the season: he still polls votes but can't win the medal." },
    ],
  },
  {
    id: "fantasy", title: "Fantasy",
    terms: [
      { term: "10–90% range", link: { href: "/about/fantasy#next-game", label: "How a next game is projected" },
        text: "The score should land inside it 8 times in 10, above it once and below it once." },
      { term: "ADP", text: "Average draft position: where a player is usually taken in real drafts on a fantasy platform." },
      { term: "Bank", link: trades,
        text: "The money a Classic squad has left: what is under the salary cap in a starting squad, or what you have "
          + "over after your trades." },
      { term: "Breakeven", link: classic,
        text: "The score a player needs in his next game to keep his AFL Fantasy Classic price the same." },
      { term: "CBA share", link: data,
        text: "Centre bounce attendances: the share of his club's centre bounces a player was at. The best sign of a real "
          + "midfield role." },
      { term: "DPP", link: { href: "/about/fantasy#dpp-watch", label: "DPP watch" },
        text: "Dual position player: one AFL Fantasy lists at two positions. New positions are added three times a season." },
      { term: "DvP", link: { href: "/about/fantasy#defence-vs-position", label: "Defence vs position" },
        text: "Defence vs position: how many more or fewer fantasy points than usual players at a position score against a club." },
      { term: "Emergency", link: squad,
        text: "An interchange player in a Classic squad marked to come on for a team-mate who gets under half the game. "
          + "He counts only if he scored more." },
      { term: "FLEX", link: ranks, text: "A starting spot that a player of any position can fill." },
      { term: "HO%", link: data, text: "The share of his ruck contests a ruckman won as a hitout." },
      { term: "INT", link: ranks, text: "The interchange: your bench in a draft league, or a player named on the bench on a team sheet." },
      { term: "Kick-in share", link: data, text: "The share of his club's kick-ins after a behind that a player took." },
      { term: "Loophole", link: { href: "/about/fantasy#loophole", label: "The vice-captain loophole" },
        text: "Trying a vice-captain who plays early in AFL Fantasy Classic, and keeping his score doubled if it is a good "
          + "one by making somebody who isn't playing the captain." },
      { term: "Magic number", link: classic,
        text: "How many dollars one fantasy point is worth in AFL Fantasy Classic. It moves each round so that prices "
          + "as a whole don't grow." },
      { term: "Market order", link: { href: "/about/fantasy#mock-draft", label: "Mock draft" },
        text: "The order the computer teams in the mock draft start from." },
      { term: "Owned", link: classic,
        text: "The share of AFL Fantasy Classic teams a player is in. AFL Fantasy's own figure." },
      { term: "Points a round", link: squad,
        text: "What a Classic squad should score in a round, on average over the next six, with the captain "
          + "counted twice." },
      { term: "Priced at", link: classic,
        text: "The average a player's AFL Fantasy Classic price stands for: his price divided by the magic number." },
      { term: "Ruck share", link: data, text: "The share of his club's ruck contests a player contested." },
      { term: "Team value", link: squad,
        text: "What a Classic squad's players cost in total at today's prices. \"Worth after R6\" is what they should "
          + "cost by then, at our projected prices. A change that adds squad value raises that; for trades, the bank "
          + "counts too." },
      { term: "TOG", text: "Time on ground: the share of a game a player was on the field for." },
      { term: "Toss-up", link: squad,
        text: "A player in a Classic squad who somebody else could replace for less than 5 points a round, counting "
          + "money. Either would do." },
      { term: "Trade", link: trades,
        text: "Swapping a player in your AFL Fantasy Classic team for another: two a round from Round 2, three in the bye "
          + "rounds. Unused ones don't carry over." },
      { term: "Value", link: classic,
        text: "On the Classic prices page, our projected average less the average a player is priced at. A plus means "
          + "he looks cheap for the games he plays." },
      { term: "VORP", link: ranks,
        text: "Value over replacement player: how many more points a player is worth than the best one likely to be left at his "
          + "position once every team in your league is full." },
      { term: "Wet adjustment", link: { href: "/about/fantasy#wet-weather", label: "Wet weather" },
        text: "The change to a player's projected score when 5mm or more of rain is expected at the ground." },
    ],
  },
];
