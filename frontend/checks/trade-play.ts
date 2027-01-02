// Plays a past season with trades: a starting squad, then one of three ways to trade each round, on real scores and
// prices (spec 2027-01-02-fantasy-classic-trades, "Testing it on past seasons"). Pure apart from HiGHS.
import { captains, evaluate } from "@/lib/classic-squad/evaluate";
import { loophole, type Runner } from "@/lib/classic-squad/loophole";
import { sideOf } from "@/lib/classic-squad/past";
import type { PastSeason, Point } from "@/lib/classic-squad/play";
import { solve, type Highs, type Limits } from "@/lib/classic-squad/solve";
import { arrange } from "@/lib/classic-squad/swaps";
import { suggest } from "@/lib/classic-squad/trades";
import type { Line, Rules, Slot, Squad, SquadInputs, SquadPlayer } from "@/lib/classic-squad/types";
import { SETTINGS } from "@/lib/classic-squad/value";

import type { Strategy } from "./trade-judge";

/** `games`: round -> player -> first bounce in ms, and time on ground (per cent) if he played. */
export type TradeSeason = Pick<PastSeason, "season" | "rules" | "trades" | "prices" | "scores" | "ours"> & {
  games: Record<string, Record<string, [number, number | null]>>;
};
/** `loopholes`: rounds with one to try, and how often the vice-captain's score was kept. */
export type TradeRun = {
  points: number; rounds: number[]; trades: number; value: number; loopholes: { tried: number; kept: number };
};

/** What is known of one of the 30 before the round: no scores, so a choice can't see them. */
export type Going = {
  id: string; slot: Slot; positions: Line[]; plays: boolean; guess: number; start: number | null;
};
/** What happened to one who played. */
export type Outcome = { real: number; ground: number | null };
/** `line`: keep the vice-captain's score at this or more, by giving `spare`, who isn't playing, the captaincy. */
export type Plan = { captain?: string; vice?: string; loophole: { spare: string; line: number } | null };

const SETTING = SETTINGS.balanced;
const CASH_RATE: Record<Exclude<Strategy, "old">, number> = { c0: 0, "c0.5": 0.5 };
/** How much a start's projections are altered, as a share. */
const ALTERED = 0.04;
/** Nothing may be cut short: an answer that took this many seconds stops the run. */
const LIMITS: Limits = { budget: 600, whole: true, onCut: () => { throw new Error("An answer was cut short"); } };

/** A normal draw that depends only on the player and the seed. */
export function noise(id: string, seed: number): number {
  let h = 2166136261 ^ (seed * 7919);
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const uniform = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h ^= h >>> 13;
    h = Math.imul(h, 3266489909);
    h ^= h >>> 16;
    return ((h >>> 0) + 0.5) / 4294967296;
  };
  return Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

const sideBy = (rules: Rules, round: number, men: Going[], outcomes: Record<string, Outcome> | null, pair: Plan) =>
  sideOf({ ...rules, bye_rounds: rules.byeRounds, bye_best: rules.byeBest }, rules.byeRounds.includes(round),
    men.map((m) => ({
      id: m.id, slot: m.slot, positions: m.positions, guess: m.plays ? m.guess : null,
      real: outcomes?.[m.id]?.real ?? null, ground: outcomes?.[m.id]?.ground ?? null,
    })), outcomes ? "real" : "guess", pair);

/** The captains for a round, chosen on projections once the teams are out. Both stand on field. */
export function plan(rules: Rules, round: number, men: Going[]): Plan {
  const { on } = sideBy(rules, round, men, null, { loophole: null });
  const runners = men.filter((m) => on.has(m.id) || !m.plays).map((m): Runner => ({
    id: m.id, slot: m.slot, positions: m.positions, chance: m.plays ? 1 : 0, score: m.plays ? m.guess : 0,
    start: m.start, out: !m.plays,
  }));
  const found = loophole(runners);
  if (found !== null && found !== "nobody") {
    return { captain: found.captain, vice: found.vice, loophole: { spare: found.spare, line: found.line } };
  }
  const { captain, vice } = captains(runners);
  return { captain: captain ?? undefined, vice: vice ?? undefined, loophole: null };
}

/** The round's real points, by the page's own rules for a round played (past.ts `sideOf`): the side picked on
 * projections from those who played, the emergencies, the best 18 in a bye round and the captain. */
export function score(rules: Rules, round: number, men: Going[], outcomes: Record<string, Outcome>, chosen: Plan):
  { points: number; kept: boolean } {
  const kept = chosen.loophole !== null && outcomes[chosen.vice!].real >= chosen.loophole.line;
  const captain = kept ? chosen.loophole!.spare : chosen.captain;
  return { points: sideBy(rules, round, men, outcomes, { ...chosen, captain }).points, kept };
}

/** A player's price for a round or, without one, the latest he had before it. */
function priceAt(s: TradeSeason, round: number, id: string): number {
  for (let r = round; r >= 1; r -= 1) {
    const price = s.prices[r]?.[id];
    if (price !== undefined) return price;
  }
  throw new Error(`No price up to round ${round} for ${id}`);
}

/** What is known before `round`: the projections after the one before it, its prices, and who plays in it. Somebody in
 * `squad` with no price or off every list stays, worth his last price and no points, until a trade takes him. */
export function inputsFor(s: TradeSeason, point: Point, round: number, squad: Squad | null): SquadInputs {
  if (point.rounds[0] !== round) throw new Error(`The projections for round ${round} start at ${point.rounds[0]}`);
  const players = point.players.filter((p) => s.prices[round]?.[p.id] !== undefined).map((p): SquadPlayer => ({
    ...p, price: s.prices[round][p.id],
    // Before Round 1 there is no news: the start is solved on projections alone.
    games: squad ? p.games.map((g, i) =>
      (g && i === 0 ? { ...g, chance: s.scores[round]?.[p.id] === undefined ? 0 : 1 } : g)) : p.games,
  }));
  const known = new Set(players.map((p) => p.id));
  const held = Object.entries(squad?.slots ?? {}).filter(([id]) => !known.has(id)).map(([id, slot]): SquadPlayer => ({
    id, positions: slot === "UTIL" ? ["MID"] : [slot], price: priceAt(s, round, id), gain: 0,
    games: point.rounds.map(() => null),
  }));
  return { rules: s.rules, rounds: point.rounds, magic: point.magic, players: [...players, ...held] };
}

/** The published test's rule (play.ts `playSeason`): the solver's best squad a few changes away, if it is better. */
function published(highs: Highs, inputs: SquadInputs, squad: Squad, count: number): Squad {
  const next = solve(highs, inputs, SETTING, {
    ...LIMITS, cap: inputs.rules.cap, near: { from: Object.keys(squad.slots), changes: count }, like: squad,
  });
  return next && evaluate(inputs, next, SETTING).total > evaluate(inputs, squad, SETTING).total ? next : squad;
}

/** The page's rule: its best set of trades, or the same players in their best places. */
function shipped(highs: Highs, inputs: SquadInputs, squad: Squad, count: number, cash: number): Squad {
  const { best } = suggest(highs, inputs, squad, SETTING, { count, locked: [], out: [] }, LIMITS, cash);
  return best ? best.squad : arrange(highs, inputs, squad, SETTING, LIMITS);
}

/** The starting squad, on projections altered a little by `seed` (0: not at all). */
export function startOf(highs: Highs, s: TradeSeason, seed: number): Squad {
  const inputs = inputsFor(s, s.ours.find((p) => p.after === -1)!, 1, null);
  const altered = seed === 0 ? inputs : { ...inputs, players: inputs.players.map((p) => {
    const by = 1 + ALTERED * noise(p.id, seed);
    return { ...p, games: p.games.map((g) => g && { ...g, score: g.score * by }) };
  }) };
  const squad = solve(highs, altered, SETTING, LIMITS);
  if (!squad) throw new Error("No squad fits");
  return squad;
}

/** `s.ours` holds the projections the strategy trades on. `until`: stop after this round (a rehearsal). */
export function playTrades(solver: Highs, s: TradeSeason, strategy: Strategy, seed: number,
                           until = Infinity): TradeRun {
  const highs: Highs = { solve: (lp, options) => {
    const r = solver.solve(lp, options);
    if (r.Status !== "Optimal" && r.Status !== "Infeasible") throw new Error(`A solve stopped early: ${r.Status}`);
    return r;
  } };
  const at = new Map(s.ours.map((p) => [p.after, p]));
  const last = Math.min(until, Math.max(...Object.keys(s.scores).map(Number)));
  let squad = startOf(highs, s, seed);
  const worth = (round: number) => Object.keys(squad.slots).reduce((t, id) => t + priceAt(s, round, id), 0);
  let bank = s.rules.cap - worth(1);
  const run: TradeRun = { points: 0, rounds: [], trades: 0, value: 0, loopholes: { tried: 0, kept: 0 } };
  for (let round = 1; round <= last; round += 1) {
    const point = at.get(round === 1 ? -1 : round - 1);
    if (!point) throw new Error(`No projections before round ${round}`);
    const now = inputsFor(s, point, round, squad);
    if (round > 1) {
      const spend = worth(round) + bank;                 // the start's cap is no limit any more
      const inputs = { ...now, rules: { ...now.rules, cap: spend } };
      const count = s.trades[round];
      const next = strategy === "old" ? published(highs, inputs, squad, count)
        : shipped(highs, inputs, squad, count, CASH_RATE[strategy]);
      const made = Object.keys(next.slots).filter((id) => !(id in squad.slots)).length;
      squad = next;
      bank = spend - worth(round);
      if (made > count || bank < 0) throw new Error(`Too many trades or too much spent before round ${round}`);
      run.trades += made;
    }
    const byId = new Map(now.players.map((p) => [p.id, p]));
    const men = Object.entries(squad.slots).map(([id, slot]): Going => {
      const p = byId.get(id)!;
      const plays = s.scores[round][id] !== undefined;
      if (plays && !p.games[0]) throw new Error(`${id} played round ${round} without a game in the projections`);
      return { id, slot, positions: p.positions, plays, guess: p.games[0]?.score ?? 0,
        start: s.games[round][id]?.[0] ?? null };
    });
    const chosen = plan(s.rules, round, men);
    const outcomes = Object.fromEntries(men.filter((m) => m.plays).map((m): [string, Outcome] =>
      [m.id, { real: s.scores[round][m.id], ground: s.games[round][m.id][1] }]));
    const { points, kept } = score(s.rules, round, men, outcomes, chosen);
    run.rounds.push(points);
    run.loopholes.tried += Number(chosen.loophole !== null);
    run.loopholes.kept += Number(kept);
  }
  return { ...run, points: run.rounds.reduce((a, b) => a + b, 0), value: worth(last) + bank };
}
