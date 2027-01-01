// Plays a past season with the solver: a starting squad, then the same trading rule each round, on real scores and
// prices (spec: "Testing it on past seasons"). Used only by `npm run squad:check`. Pure apart from HiGHS.
import { evaluate } from "@/lib/classic-squad/evaluate";
import { solve, type Highs } from "@/lib/classic-squad/solve";
import {
  LINES, type Line, type Rules, type Setting, type Squad, type SquadInputs, type SquadPlayer,
} from "@/lib/classic-squad/types";

export type Point = {                       // what was known after a round (-1: before the season)
  after: number;
  rounds: number[];
  magic: number;
  players: SquadPlayer[];
};
export type PastSeason = {
  season: number;
  rules: Rules;
  trades: Record<string, number>;           // round -> trades allowed before it
  prices: Record<string, Record<string, number>>;   // round -> player -> price for it
  scores: Record<string, Record<string, number>>;   // round -> player -> what he scored; absent: didn't play
  ours: Point[];
  naive: Point[];                           // last season's averages in place of our projections
  plain: Point[];                           // last season's averages for scores, our chances of playing
};
export type Played = { points: number; rounds: number[]; trades: number; value: number };

type Man = { id: string; slot: string; positions: Line[]; guess: number; real: number };

/** A round's real score: the side picked on expected scores from those who played, as a coach sees the teams. */
export function roundScore(rules: Rules, round: number, men: Man[]): number {
  const order = (a: Man, b: Man) => b.guess - a.guess || (a.id < b.id ? -1 : 1);
  const spare = [...men].filter((m) => m.slot === "UTIL");
  const on = LINES.flatMap((line) => {
    const mine = men.filter((m) => m.slot === line).sort(order).slice(0, rules.field[line]);
    while (mine.length < rules.field[line]) {
      const i = spare.findIndex((m) => m.positions.includes(line));
      if (i < 0) break;
      mine.push(...spare.splice(i, 1));
    }
    return mine;
  });
  const scores = on.map((m) => m.real).sort((a, b) => b - a);
  const counted = rules.byeRounds.includes(round) ? scores.slice(0, rules.byeBest) : scores;
  const captain = [...on].sort(order)[0];
  return counted.reduce((a, b) => a + b, 0) + (captain?.real ?? 0);
}

/** A player's price for a round or, without one, the latest he had before it. */
function priceAt(s: PastSeason, round: number, id: string): number {
  for (let r = round; r >= 1; r -= 1) {
    const price = s.prices[r]?.[id];
    if (price !== undefined) return price;
  }
  return 0;
}

export function playSeason(highs: Highs, s: PastSeason, points: Point[], setting: Setting): Played {
  const at = new Map(points.map((p) => [p.after, p]));
  const inputs = (p: Point, round: number): SquadInputs =>
    ({ rules: s.rules, rounds: p.rounds, magic: p.magic,
       players: p.players.filter((x) => s.prices[round]?.[x.id] !== undefined)
         .map((x) => ({ ...x, price: s.prices[round][x.id] })) });
  const last = Math.max(...Object.keys(s.scores).map(Number));
  let now = inputs(at.get(-1)!, 1);
  let squad: Squad = solve(highs, now, setting)!;
  let bank = s.rules.cap - evaluate(now, squad, setting).cost;
  let trades = 0;
  const rounds: number[] = [];
  for (let round = 1; round <= last; round += 1) {
    const point = at.get(round - 1);
    if (round > 1 && point) {
      now = inputs(point, round);
      const known = new Set(now.players.map((p) => p.id));
      // Off every list mid-season: he stays in the squad, worth his price, until a trade takes him.
      const held = Object.keys(squad.slots).filter((id) => !known.has(id));
      now.players.push(...held.map((id): SquadPlayer => ({
        id, positions: squad.slots[id] === "UTIL" ? ["MID"] : [squad.slots[id] as Line],
        price: priceAt(s, round, id), gain: 0, games: point.rounds.map(() => null),
      })));
      const mine = evaluate(now, squad, setting);
      const next = solve(highs, now, setting, {
        cap: mine.cost + bank, near: { from: Object.keys(squad.slots), changes: s.trades[round] }, like: squad,
      });
      if (next) {
        const then = evaluate(now, next, setting);
        if (then.total > mine.total) {
          trades += Object.keys(next.slots).filter((id) => !(id in squad.slots)).length;
          bank += mine.cost - then.cost;
          squad = next;
        }
      }
    }
    const byId = new Map(now.players.map((p) => [p.id, p]));
    const column = now.rounds.indexOf(round);
    const men = Object.entries(squad.slots).filter(([id]) => s.scores[round]?.[id] !== undefined)
      .map(([id, slot]): Man => ({
        id, slot, positions: byId.get(id)?.positions ?? [], guess: byId.get(id)?.games[column]?.score ?? 0,
        real: s.scores[round][id],
      }));
    rounds.push(roundScore(s.rules, round, men));
  }
  const value = Object.keys(squad.slots).reduce((t, id) => t + priceAt(s, last, id), bank);
  return { points: rounds.reduce((a, b) => a + b, 0), rounds, trades, value };
}
