// @vitest-environment node
import { beforeAll, expect, test, vi } from "vitest";

import { better } from "@/lib/classic-squad/better";
import { evaluate } from "@/lib/classic-squad/evaluate";
import { solve, SolverTimeout, type Highs } from "@/lib/classic-squad/solve";
import { arrange, placings } from "@/lib/classic-squad/swaps";
import { polish } from "@/lib/classic-squad/tidy";
import { bestTrades, suggest, withCash } from "@/lib/classic-squad/trades";
import type { Line, Setting, Slot, Squad, SquadInputs } from "@/lib/classic-squad/types";

import { loadHighs, player, pool, RULES, SMALL } from "./classic-squad-helpers";

const SET: Setting = { money: 1, elite: 0.25 };
const none = { locked: [], out: [] };
vi.setConfig({ testTimeout: 30_000 });      // solves take seconds on a busy machine
let highs: Highs;
beforeAll(async () => { highs = await loadHighs(); });

/** A full squad that isn't the best, with `bank` to spend: solved for points turned upside down. */
function worse(inputs: SquadInputs, bank: number): { squad: Squad; inputs: SquadInputs } {
  const flipped = { ...inputs, players: inputs.players.map((p) => ({ ...p, gain: 0,
    games: p.games.map((g) => g && { ...g, score: 120 - g.score }) })) };
  const squad = solve(highs, flipped, SET)!;
  return { squad, inputs: { ...inputs, rules: { ...inputs.rules, cap: evaluate(inputs, squad, SET).cost + bank } } };
}

/** The best total of every legal squad of a small board with at most `count` players not in `squad`. */
function bestOfAll(inputs: SquadInputs, squad: Squad, count: number): number {
  const order: Slot[] = ["DEF", "DEF", "MID", "MID", "RUC", "FWD", "UTIL"];
  const byId = new Map(inputs.players.map((p) => [p.id, p]));
  let top = -Infinity;
  const go = (k: number, from: number, slots: Record<string, Slot>, cost: number, fresh: number) => {
    if (cost > inputs.rules.cap || fresh > count) return;
    if (k === order.length) { top = Math.max(top, evaluate(inputs, { slots }, SET, byId).total); return; }
    inputs.players.forEach((p, i) => {
      if (p.id in slots || (order[k] === order[k - 1] && i < from)) return;
      if (order[k] === "UTIL" || p.positions.includes(order[k] as Line)) {
        go(k + 1, i, { ...slots, [p.id]: order[k] }, cost + p.price, fresh + (p.id in squad.slots ? 0 : 1));
      }
    });
  };
  go(0, 0, {}, 0, 0);
  return top;
}

test.each([[1, 50], [2, 80], [3, 60], [4, 60]])("never more trades than are left, never more money than there is " +
  "(seed %i, %i players)", (seed, n) => {
  const { squad, inputs } = worse(pool(n, seed, RULES), 40_000);
  const start = evaluate(inputs, arrange(highs, inputs, squad, SET), SET).total;
  for (const count of [1, 2, 3]) {
    const { best, fewer, others } = suggest(highs, inputs, squad, SET, { count, ...none });
    expect(best).not.toBeNull();
    for (const set of [best, fewer, ...others]) {
      if (!set) continue;
      expect(set.trades.length).toBeLessThanOrEqual(count);
      expect(set.bank).toBe(inputs.rules.cap - evaluate(inputs, set.squad, SET).cost);
      expect(set.bank).toBeGreaterThanOrEqual(0);
      expect(set.total).toBeCloseTo(evaluate(inputs, set.squad, SET).total - start, 6);
      expect(set.trades.map((t) => t.in).sort())
        .toEqual(Object.keys(set.squad.slots).filter((id) => !(id in squad.slots)).sort());
    }
    expect(others.every((o) => o.total <= best!.total)).toBe(true);
    const offered = [best, fewer, ...others].flatMap((o) => (o ? [Object.keys(o.squad.slots).sort().join()] : []));
    expect(new Set(offered).size).toBe(offered.length);                // never the same trades twice
    if (fewer) expect(fewer.trades.length).toBeLessThan(best!.trades.length);
  }
});

test.each([1, 2, 3, 4, 5, 6])("two trades on a small board: nearly the best of every pair (seed %i)", (seed) => {
  const { squad, inputs } = worse(pool(14, seed, SMALL), 100_000);
  const start = evaluate(inputs, arrange(highs, inputs, squad, SET), SET).total;
  const top = bestOfAll(inputs, squad, 2);        // every legal squad keeping five of the seven, by evaluate()
  const { best } = suggest(highs, inputs, squad, SET, { count: 2, ...none });
  // At least, not more: on seed 2 no one or two trades help, so both are 0.
  expect(best?.total ?? 0).toBeGreaterThanOrEqual(0.85 * (top - start));
});

/** A dear midfielder far better than `mOut`, $200k over him; a defender as good as `dCheapOut`, $300k less. */
const DEAR = [
  player("dStay", ["DEF"], 500_000, 80), player("dCheapOut", ["DEF"], 600_000, 62),
  player("mStay", ["MID"], 500_000, 80), player("mOut", ["MID"], 500_000, 60),
  player("r", ["RUC"], 500_000, 80), player("f", ["FWD"], 500_000, 80), player("u", ["FWD"], 300_000, 40),
];
const upDownSquad: Squad = { slots: { dStay: "DEF", dCheapOut: "DEF", mStay: "MID", mOut: "MID", r: "RUC", f: "FWD",
  u: "UTIL" } };
const upDown: SquadInputs = {
  rules: { ...SMALL, cap: DEAR.reduce((t, p) => t + p.price, 0) }, rounds: [1, 2, 3], magic: 10_000,
  players: [...DEAR, player("dCheaper", ["DEF"], 300_000, 61), player("mDear", ["MID"], 700_000, 120)],
};

test("one down, one up: the pair is found and says which can't be made alone", () => {
  // The dear midfielder is far better, but only the money from the other trade pays for him.
  const r = suggest(highs, upDown, upDownSquad, { money: 0, elite: 0.25 }, { count: 2, ...none });
  expect(r.best!.trades).toEqual([{ out: "dCheapOut", in: "dCheaper", alone: expect.anything() },
    { out: "mOut", in: "mDear", alone: null }]);
  expect(r.best!.bank).toBe(100_000);
  expect(Object.keys(r.best!.trades[0].alone!.slots)).toEqual(expect.arrayContaining(["dCheaper", "mOut"]));
});

test("held players stay, avoided ones don't come in; no trades left or nothing better: none", () => {
  const { squad, inputs } = worse(pool(50, 1, RULES), 40_000);
  const ask = { count: 2, ...none };
  const first = suggest(highs, inputs, squad, SET, ask).best!;
  const [gone, came] = [first.trades.map((t) => t.out), first.trades.map((t) => t.in)];

  const held = suggest(highs, inputs, squad, SET, { ...ask, locked: gone });
  const avoided = suggest(highs, inputs, squad, SET, { ...ask, out: came });
  expect(held.best).not.toBeNull();
  expect(avoided.best).not.toBeNull();
  for (const s of [held.best, held.fewer, ...held.others]) {
    if (s) expect(gone.every((id) => id in s.squad.slots)).toBe(true);
  }
  for (const s of [avoided.best, avoided.fewer, ...avoided.others]) {
    if (s) expect(came.some((id) => id in s.squad.slots)).toBe(false);
  }

  const nothing = { best: null, fewer: null, others: [] };
  expect(suggest(highs, inputs, squad, SET, { count: 0, ...none })).toEqual(nothing);
  const ours = better(highs, inputs, solve(highs, inputs, SET)!, SET);
  expect(suggest(highs, inputs, ours, SET, ask)).toEqual(nothing);
});

test("cash: at 0 nothing changes; at a high rate the same trade must earn its money", () => {
  const { squad, inputs } = worse(pool(80, 2, RULES), 200_000);
  expect(withCash(inputs, SET, 0)).toBe(inputs);
  const [free, dear] = [0, 3].map((c) => bestTrades(highs, inputs, squad, SET, { count: 2, ...none }, {}, c));
  expect(dear === null || dear.bank >= free!.bank).toBe(true);
});

test("short of time: what it found, said to be cut short; nothing found is an error, never \"none\"", () => {
  const { squad, inputs } = worse(pool(50, 1, RULES), 40_000);
  const ask = { count: 2, ...none };
  const late = { Status: "Time limit reached", ObjectiveValue: Infinity, Columns: {} };
  const whole = suggest(highs, inputs, squad, SET, ask);
  let calls = 0;
  const slow: Highs = { solve: (lp, o) => (/ near: .* >= 28\n/.test(lp) && ++calls > 1 ? late : highs.solve(lp, o)) };
  const onCut = vi.fn();
  // The second two-trade question never comes back, so there are no other sets.
  const part = suggest(slow, inputs, squad, SET, ask, { onCut });
  expect(onCut).toHaveBeenCalled();
  expect(part.best!.total).toBeGreaterThan(0);
  expect(part.best!.total).toBeLessThanOrEqual(whole.best!.total + 1e-9);
  expect(() => suggest({ solve: () => late }, inputs, squad, SET, ask)).toThrow(SolverTimeout);
});

test.each([3, 4, 6])("already overspent: nothing that still can't be paid for (seed %i)", (seed) => {
  const { squad, inputs } = worse(pool(60, seed, RULES), -50_000);
  const set = bestTrades(highs, inputs, squad, SET, { count: 1, ...none });
  expect(set?.bank ?? 0).toBeGreaterThanOrEqual(0);
});

test.each([1, 2, 3])("going swap by swap keeps to the trades, the money and who may move (%i trades)", (count) => {
  const { squad, inputs } = worse(pool(50, 5, RULES), 100_000);
  const free = polish(inputs, squad, squad, SET, { count, out: [], locked: [] });
  const gone = Object.keys(squad.slots).filter((id) => !(id in free.slots));
  const came = Object.keys(free.slots).filter((id) => !(id in squad.slots));
  expect(came.length).toBeGreaterThan(0);
  const tied = polish(inputs, squad, squad, SET, { count, out: came, locked: gone });
  for (const s of [free, tied]) {
    expect(Object.keys(s.slots).filter((id) => !(id in squad.slots)).length).toBeLessThanOrEqual(count);
    expect(evaluate(inputs, s, SET).cost).toBeLessThanOrEqual(inputs.rules.cap);
  }
  expect(gone.every((id) => id in tied.slots) && came.every((id) => !(id in tied.slots))).toBe(true);
  const one = polish(inputs, squad, squad, SET, { count, out: [], locked: [] }, () => false);      // no time: one swap
  expect(Object.keys(one.slots).filter((id) => !(id in squad.slots))).toHaveLength(1);
});

test("team-mates change place only where it gains something", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { squad, inputs } = worse(pool(60, seed, RULES), 80_000);
    const { best, others } = suggest(highs, inputs, squad, SET, { count: 1, ...none });
    const from = arrange(highs, inputs, squad, SET);
    const moves = (s: Squad) => Object.keys(from.slots)
      .filter((id) => id in s.slots && s.slots[id] !== from.slots[id]).length;
    const byId = new Map(inputs.players.map((p) => [p.id, p]));
    const total = (s: Squad) => evaluate(inputs, s, SET).total;
    for (const set of [best!, ...others]) {
      const [{ out, in: next }] = set.trades;
      const simpler = placings(from, out, byId.get(next)!, byId)
        .filter((s) => moves(s) < moves(set.squad) && total(s) >= total(set.squad));
      expect(simpler).toEqual([]);
    }
  }
});
