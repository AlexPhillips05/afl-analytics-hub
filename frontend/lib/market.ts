import type { Game } from "@/lib/api";
import { team } from "@/lib/teams";

/**
 * The betting market's view of a game (Squiggle's "Punters", a consensus of bookmakers' odds; display only): the club
 * it tips, at what chance, whether that differs from our tip, and how it came out. Null when it has no tip.
 */
export function marketView(game: Game) {
  const m = game.market;
  if (!m) return null;
  const tipIsHome = m.tip === game.home_team;
  return {
    tipped: team(m.tip),
    tipIsHome,
    chance: tipIsHome ? m.home_win_prob : 1 - m.home_win_prob,
    disagrees: m.tip !== game.tip,
    correct: m.tip_correct,
    margin: m.pred_home_margin,
  } as const;
}
