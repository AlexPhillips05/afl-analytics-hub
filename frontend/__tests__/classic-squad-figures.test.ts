import { expect, test } from "vitest";

import { captains, evaluate, usage } from "@/lib/classic-squad/evaluate";
import {
  LINES, type Line, type Rules, type Setting, type Slot, type Squad, type SquadInputs,
} from "@/lib/classic-squad/types";
import { KEEP, keepWeights, moneyValue, pointsValue, SETTINGS } from "@/lib/classic-squad/value";

import { player, pool, random, RULES, SMALL } from "./classic-squad-helpers";

const POINTS: Setting = { money: 0, elite: 1 };

test("usage: a man is used if he plays and too few better ones do", () => {
  expect(usage([{ chance: 1 }, { chance: 0.5 }, { chance: 1 }], 2)).toEqual([1, 0.5, 0.5]);
  expect(usage([{ chance: 0.8 }, { chance: 0.9 }], 1)[1]).toBeCloseTo(0.9 * 0.2);
});

test("value: points fade with the chance he is still there; money counts once he is sold, less for elites", () => {
  const p = player("a", ["MID"], 500_000, 80, { gain: 100_000 }, 0.5);
  const keep = keepWeights(8);
  expect(pointsValue({ ...p, games: [{ chance: 0.5, score: 80 }, null] }, keep)).toBe(40);
  // Sold by the seventh round or the eighth: the price change is his price after the sixth.
  const sold = (1 - KEEP ** 6) + (1 - KEEP ** 7);
  expect(moneyValue(p, keep, 10_000, { money: 1, elite: 0.25 })).toBeCloseTo(10 * sold);
  expect(moneyValue(p, keepWeights(6), 10_000, { money: 1, elite: 0.25 })).toBe(0);
  expect(moneyValue({ ...p, price: 850_000 }, keep, 10_000, { money: 1, elite: 0.25 })).toBeCloseTo(2.5 * sold);
  expect(moneyValue({ ...p, price: 849_000 }, keep, 10_000, { money: 2, elite: 0.25 })).toBeCloseTo(20 * sold);
});

test("captains: the vice-captain's score counts when the captain misses", () => {
  const got = captains([{ id: "a", chance: 0.5, score: 120 }, { id: "b", chance: 1, score: 100 },
    { id: "c", chance: 1, score: 90 }]);
  expect(got).toEqual({ points: 0.5 * 120 + 0.5 * 100, captain: "a", vice: "b" });
});

test("captains: the visitor's choice counts, unless he can't play; the best of the rest goes with him", () => {
  const men = [{ id: "a", chance: 1, score: 120 }, { id: "b", chance: 0.5, score: 100 }, { id: "c", chance: 0, score: 90 }];
  expect(captains(men, { captain: "b" })).toEqual({ points: 0.5 * 100 + 0.5 * 120, captain: "b", vice: "a" });
  expect(captains(men, { vice: "a" })).toEqual({ points: 0.5 * 100 + 0.5 * 120, captain: "b", vice: "a" });
  expect(captains(men, { captain: "c" })).toEqual(captains(men));
  expect(captains(men, { captain: "gone", vice: "c" })).toEqual(captains(men));
});

test("a chosen captain changes his round's points only", () => {
  const { inputs, squad } = small();
  const ours = evaluate(inputs, squad, POINTS);
  const two = { ...inputs, rounds: [1, 2], players: inputs.players.map((p) => ({ ...p, games: [p.games[0], p.games[0]] })) };
  const got = evaluate(two, squad, POINTS, undefined, { 2: { captain: "m2" } }).rounds;
  expect(got[0]).toEqual(ours.rounds[0]);
  expect(got[1]).toEqual({ round: 2, points: ours.rounds[0].points - 50, captain: "m2", vice: "m1" });
});

function small(over: Partial<SquadInputs> = {}): { inputs: SquadInputs; squad: Squad } {
  const players = [player("d1", ["DEF"], 1, 80, {}, 0.5, 1), player("d2", ["DEF"], 1, 60, {}, 1, 1),
    player("m1", ["MID"], 1, 100, {}, 1, 1), player("m2", ["MID"], 1, 50, {}, 1, 1),
    player("r1", ["RUC"], 1, 70, {}, 0.5, 1),
    player("f1", ["FWD"], 1, 40, {}, 1, 1), player("u1", ["RUC", "FWD"], 1, 30, {}, 1, 1)];
  const slots: Record<string, Slot> = { d1: "DEF", d2: "DEF", m1: "MID", m2: "MID", r1: "RUC", f1: "FWD", u1: "UTIL" };
  return { inputs: { rules: SMALL, rounds: [1], magic: 10_000, players, ...over }, squad: { slots } };
}

test("a round by hand: bench and utility cover, captain on top", () => {
  const { inputs, squad } = small();
  // DEF 0.5 x 80 + 0.5 x 60 = 70; MID 100; RUC 0.5 x 70 + 0.5 x 30 (the utility) = 50; FWD 40; captain 100.
  expect(evaluate(inputs, squad, POINTS).rounds[0]).toMatchObject({ points: 70 + 100 + 50 + 40 + 100, captain: "m1" });
});

test("a bye: no game, no points, and only the best scores count in a bye round", () => {
  const { inputs, squad } = small({ rules: { ...SMALL, byeRounds: [1], byeBest: 2 } });
  inputs.players.forEach((p) => { p.games = [{ chance: 1, score: p.games[0]!.score }]; });
  expect(evaluate(inputs, squad, POINTS).rounds[0].points).toBe(100 + 80 + 100);
  inputs.players.find((p) => p.id === "m1")!.games = [null];
  expect(evaluate(inputs, squad, POINTS).rounds[0].points).toBe(80 + 70 + 80);
});

/** Expected points of a round before the captain, from every combination of who plays. */
function playedOut(inputs: SquadInputs, squad: Squad, i: number, best: number): number {
  const men = inputs.players.filter((p) => p.id in squad.slots).map((p) => ({ p, ...p.games[i]! }));
  const withUtility = (at: Line | null) => {
    let total = 0;
    for (let on = 0; on < 2 ** men.length; on += 1) {
      let chance = 1;
      const playing = men.filter((m, k) => {
        const plays = Boolean(on & (1 << k));
        chance *= plays ? m.chance : 1 - m.chance;
        return plays;
      });
      const line = (id: string) => (squad.slots[id] === "UTIL" ? at : squad.slots[id]);
      const scores = LINES.flatMap((l) => playing.filter((m) => line(m.p.id) === l).map((m) => m.score)
        .sort((a, b) => b - a).slice(0, inputs.rules.field[l]));
      total += chance * scores.sort((a, b) => b - a).slice(0, best).reduce((a, b) => a + b, 0);
    }
    return total;
  };
  const utility = men.find((m) => squad.slots[m.p.id] === "UTIL")!;
  return Math.max(...utility.p.positions.map(withUtility));
}

const DEEPER: Rules = {
  ...RULES, squad: { DEF: 3, MID: 3, RUC: 2, FWD: 2 }, field: { DEF: 2, MID: 2, RUC: 1, FWD: 1 },
};
const PLAYED_OUT = [SMALL, DEEPER].flatMap((rules) => [2, 3, 4].flatMap((best) => [1, 2, 3].map((seed) =>
  ({ rules: { ...rules, byeRounds: [2], byeBest: best }, best, seed, men: rules === SMALL ? 7 : 11 }))));

test.each(PLAYED_OUT)("exactly what every combination of who plays gives: $men men, best $best, squad $seed",
  ({ rules, best, seed }) => {
    const inputs = pool(44, seed, rules, 2);
    const slots: Record<string, Slot> = {};
    for (const line of LINES) {
      inputs.players.filter((p) => p.positions[0] === line).slice(0, rules.squad[line])
        .forEach((p) => { slots[p.id] = line; });
    }
    slots[inputs.players.find((p) => p.positions.length === 2 && !(p.id in slots))!.id] = "UTIL";
    const got = evaluate(inputs, { slots }, POINTS).rounds;
    [Infinity, best].forEach((top, i) => {
      const men = inputs.players.filter((p) => p.id in slots).map((p) => ({ id: p.id, ...p.games[i]! }));
      expect(Math.abs(got[i].points - captains(men).points - playedOut(inputs, { slots }, i, top))).toBeLessThan(1e-9);
    });
  });

test("eight rounds by hand: points, money, cost and gain", () => {
  const games = (scores: (number | null)[]) => scores.map((score) => (score === null ? null : { chance: 1, score }));
  const inputs: SquadInputs = { rules: RULES, rounds: [1, 2, 3, 4, 5, 6, 7, 8], magic: 10_000, players: [
    player("m", ["MID"], 500_000, 0, { gain: 100_000, games: games([100, 80, 80, 80, 80, 80, 80, 80]) }),
    player("f", ["FWD"], 900_000, 0, { gain: -20_000, games: games([60, null, 60, 60, 60, 60, 60, 60]) })] };
  const got = evaluate(inputs, { slots: { m: "MID", f: "FWD" } }, { money: 2, elite: 0.25 });
  expect(got.rounds.map((r) => r.points)).toEqual([260, 160, 220, 220, 220, 220, 220, 220]);
  // Weights 1, 0.926, 0.8575, 0.7940, 0.7353, 0.6809, 0.6305, 0.5838: 6.2079 in all.
  // (260 + 0.926 x 160 + 4.2819 x 220) / 6.2079 = 1350.18 / 6.2079.
  expect(got.points).toBeCloseTo(217.49, 2);
  // 2 x (10 - 2 x 0.25, as he is an elite) x (0.3695 + 0.4162) / 6.2079.
  expect(got.money).toBeCloseTo(2.40, 2);
  expect(got.total).toBeCloseTo(got.points + got.money, 9);
  expect([got.cost, got.gain]).toEqual([1_400_000, 80_000]);
});

test("the order of the slots changes nothing, to the last digit", () => {
  const inputs = pool(44, 5, { ...DEEPER, byeRounds: [2], byeBest: 4 });
  const entries = inputs.players.slice(0, 11).map((p, i): [string, Slot] => [p.id, i === 10 ? "UTIL" : p.positions[0]]);
  const one = evaluate(inputs, { slots: Object.fromEntries(entries) }, SETTINGS.build);
  expect(evaluate(inputs, { slots: Object.fromEntries([...entries].reverse()) }, SETTINGS.build)).toEqual(one);
});

test("a full squad's figures agree with playing the round out many times", () => {
  const inputs = pool(120, 7, { ...RULES, byeRounds: [2] }, 2);
  const slots: Record<string, Slot> = {};
  for (const line of ["DEF", "MID", "RUC", "FWD"] as const) {
    inputs.players.filter((p) => p.positions[0] === line && !(p.id in slots)).slice(0, RULES.squad[line])
      .forEach((p) => { slots[p.id] = line; });
  }
  const r = random(3);
  const totals = [0, 0];
  const SIMS = 20_000;
  for (let s = 0; s < SIMS; s += 1) {
    inputs.rounds.forEach((_, i) => {
      const on = inputs.players.filter((p) => slots[p.id] && r() < p.games[i]!.chance);
      const scores = (["DEF", "MID", "RUC", "FWD"] as const).flatMap((l) => on.filter((p) => slots[p.id] === l)
        .map((p) => p.games[i]!.score).sort((a, b) => b - a).slice(0, RULES.field[l])).sort((a, b) => b - a);
      totals[i] += scores.slice(0, i === 1 ? 18 : 22).reduce((a, b) => a + b, 0);
    });
  }
  const got = evaluate(inputs, { slots }, POINTS).rounds;
  got.forEach((g, i) => {
    const men = inputs.players.filter((p) => slots[p.id]).map((p) => ({ id: p.id, ...p.games[i]! }));
    expect(Math.abs((g.points - captains(men).points) / (totals[i] / SIMS) - 1)).toBeLessThan(0.01);
  });
});

test("the page's setting: no money, the arithmetic value, and four times it", () => {
  expect([SETTINGS.fast.money, SETTINGS.balanced.money, SETTINGS.build.money]).toEqual([0, 1, 4]);
});
