// What a player is worth to a starting squad, in points: his games, and the money his price should make. Pure.
import { AHEAD, type Setting, type SquadInputs, type SquadPlayer } from "@/lib/classic-squad/types";

/** Chance a player is still in the squad a round later: about 51 trades over 23 rounds for 30 places. */
export const KEEP = 0.926;
/** Priced at this average or more: a player people rarely sell. */
export const ELITE = 85;
/** What a dollar left in the bank is worth against a dollar of price change (npm run trades:check). */
export const CASH = 0;

export const keepWeights = (rounds: number): number[] => Array.from({ length: rounds }, (_, i) => KEEP ** i);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Expected points over the rounds left, each counted by the chance he is still in the squad. */
export function pointsValue(p: SquadPlayer, keep: number[]): number {
  return sum(p.games.map((g, i) => (g ? keep[i] * g.chance * g.score : 0)));
}

/** Points the money should buy: once he is sold his price change buys `gain / magic` more points a round. Counted from
 * the round after AHEAD, as the change is only made by then; nothing when no rounds are left after it. */
export function moneyValue(p: SquadPlayer, keep: number[], magic: number, setting: Setting): number {
  const share = p.price / magic >= ELITE ? setting.elite : 1;
  return setting.money * share * (p.gain / magic) * sum(keep.slice(AHEAD).map((k) => 1 - k));
}

/** Divide a total by this to read it as points a round. */
export const perRound = (inputs: SquadInputs): number => sum(keepWeights(inputs.rounds.length));

/** The page's setting. `elite`: how much of an elite player's price change counts. Set by `npm run squad:check`. */
export const SETTINGS = {
  fast: { money: 0, elite: 0.25 }, balanced: { money: 1, elite: 0.25 }, build: { money: 4, elite: 0.25 },
} satisfies Record<string, Setting>;
