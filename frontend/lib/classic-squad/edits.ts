// A visitor's own average or chance of playing for a player, and what it does to his projected price. Pure.
// The price formula is data_pipeline/fantasy_classic/prices.py's; both pass price_cases.json.
import { AHEAD, type Game, type SquadPlayer } from "@/lib/classic-squad/types";

const WEIGHTS = [5, 4, 3, 2, 1].map((w) => w / 15);
const MOVE = 0.25;

export type Edit = { average?: number; chance?: number };      // points if he plays; 0 to 1

/** The price after a game, unrounded. `scores`: his latest five this season, latest first, null for none yet. */
export function nextPrice(old: number, scores: (number | null)[], magic: number): number {
  let points = 0;
  let missing = 0;
  WEIGHTS.forEach((w, i) => { const s = scores[i] ?? null; if (s === null) missing += w; else points += w * s; });
  return (1 - MOVE + MOVE * missing) * old + MOVE * magic * points;
}

/** A game with an expected score. The API sends a score of 0 where there is no projection. */
const projected = (g: Game): g is NonNullable<Game> => g !== null && g.score > 0;

/** His expected price change, over every way he could play or miss the next AHEAD rounds, scoring as expected when he
 * plays. `magic`: one per round ahead. */
export function expectedGain(price: number, recent: number[], games: Game[], magic: number[]): number {
  const ahead = games.slice(0, AHEAD);
  const after = (i: number, now: number, scores: number[]): number => {      // his mean price at the end
    if (i >= ahead.length) return now;
    const g = ahead[i];
    if (!projected(g) || g.chance <= 0) return after(i + 1, now, scores);
    const latest = [g.score, ...scores].slice(0, 5);
    const plays = after(i + 1, nextPrice(now, latest, magic[i] ?? magic[magic.length - 1]), latest);
    return g.chance >= 1 ? plays : g.chance * plays + (1 - g.chance) * after(i + 1, now, scores);
  };
  return after(0, price, recent.slice(0, 5)) - price;
}

/** His average over the rounds left, if he plays. Games without a projection are left out. */
export function averageOf(games: Game[]): number | null {
  const on = games.filter(projected).filter((g) => g.chance > 0);
  const chance = on.reduce((t, g) => t + g.chance, 0);
  return chance > 0 ? on.reduce((t, g) => t + g.chance * g.score, 0) / chance : null;
}

/** The player with the visitor's numbers. An average is his average with any new chance in place, and is the
 * score of a game without a projection. Our projected price moves by what the formula says the edit is worth. */
export function withEdit(p: SquadPlayer, edit: Edit | undefined, recent: number[], magic: number[]): SquadPlayer {
  if (!edit || (edit.average === undefined && edit.chance === undefined)) return p;
  const { average, chance } = edit;
  const placed = p.games.map((g): Game =>
    (g && (average !== undefined || projected(g)) ? { ...g, chance: chance ?? g.chance } : g));
  const ours = averageOf(placed);
  const games = average === undefined ? placed : placed.map((g): Game =>
    g && { ...g, score: ours && projected(g) ? g.score * (average / ours) : average });
  // No magic numbers: price figures are off, so an edit moves no price.
  const change = magic.length === 0 ? 0
    : expectedGain(p.price, recent, games, magic) - expectedGain(p.price, recent, p.games, magic);
  return { ...p, games, gain: p.gain + change };
}
