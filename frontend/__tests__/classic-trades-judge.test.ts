// @vitest-environment node
import { beforeAll, expect, test } from "vitest";

import { playSeason, type Point } from "@/lib/classic-squad/play";
import type { Highs } from "@/lib/classic-squad/solve";
import type { Line, Rules, Slot } from "@/lib/classic-squad/types";
import { SETTINGS } from "@/lib/classic-squad/value";

import { judge, type Result, SEASONS, SEEDS, type Strategy } from "../checks/trade-judge";
import {
  type Going, inputsFor, noise, type Outcome, plan, playTrades, score, startOf, type TradeSeason,
} from "../checks/trade-play";
import { loadHighs, pool, SMALL } from "./classic-squad-helpers";

let highs: Highs;
beforeAll(async () => { highs = await loadHighs(); });

const HOUR = 3_600_000;
/** Two defenders and two midfielders on field, one of each on the bench. */
const RULES: Rules = {
  ...SMALL, squad: { DEF: 3, MID: 3, RUC: 1, FWD: 1 }, field: { DEF: 2, MID: 2, RUC: 1, FWD: 1 },
};
/** `real` null: he isn't playing. */
type Case = [id: string, slot: Slot, guess: number, real: number | null, ground?: number, start?: number];
const usual: Case[] = [
  ["d1", "DEF", 90, 80], ["d2", "DEF", 80, 70], ["d3", "DEF", 60, 65], ["m1", "MID", 110, 100], ["m2", "MID", 100, 130],
  ["m3", "MID", 70, 75], ["r1", "RUC", 85, 50], ["f1", "FWD", 75, 40], ["u1", "UTIL", 50, 55],
];
/** The usual side with some rows replaced, played. */
function played(changes: Case[] = [], rules = RULES, round = 9) {
  const cases = usual.map((c) => changes.find(([id]) => id === c[0]) ?? c);
  const men = cases.map(([id, slot, guess, real, , start = 0]): Going => ({
    id, slot, positions: [slot === "UTIL" ? "FWD" : slot as Line], plays: real !== null, guess, start }));
  const outcomes = Object.fromEntries(cases.flatMap(([id, , , real, ground = 80]): [string, Outcome][] =>
    (real === null ? [] : [[id, { real, ground }]])));
  const chosen = plan(rules, round, men);
  return { chosen, ...score(rules, round, men, outcomes, chosen) };
}
const SIDE = 80 + 70 + 100 + 130 + 50 + 40;

test("a side picked on projections, the captain twice whatever the vice-captain scores", () => {
  const { chosen, points, kept } = played();
  expect(chosen).toEqual({ captain: "m1", vice: "m2", loophole: null });
  expect([points, kept]).toEqual([SIDE + 100, false]);
});

test("an emergency comes on for a short game in his line, only where he scored more", () => {
  expect(played([["d2", "DEF", 80, 20, 30]]).points).toBe(SIDE - 70 + 65 + 100);
  expect(played([["d2", "DEF", 80, 20, 50]]).points).toBe(SIDE - 70 + 20 + 100);
  expect(played([["d2", "DEF", 80, 68, 30]]).points).toBe(SIDE - 70 + 68 + 100);
  // One emergency a line: the second short game stands.
  expect(played([["d1", "DEF", 90, 30, 40], ["d2", "DEF", 80, 20, 30]]).points).toBe(SIDE - 150 + 30 + 65 + 100);
});

test("a captain under half the game: the vice-captain is doubled if he scored more", () => {
  expect(played([["m1", "MID", 110, 20, 20]]).points).toBe(SIDE - 100 + 75 + 130);
  expect(played([["m1", "MID", 110, 20, 20], ["m2", "MID", 100, 15]]).points).toBe(SIDE - 230 + 75 + 15 + 20);
});

test("only the best scores count in a bye round", () => {
  expect(played([], { ...RULES, byeRounds: [9], byeBest: 4 }).points).toBe(130 + 100 + 80 + 70 + 100);
  expect(played([], { ...RULES, byeRounds: [9], byeBest: 4 }, 8).points).toBe(SIDE + 100);
});

test("loophole: an early vice-captain's score is kept at the line, not under it", () => {
  const idle: Case = ["d3", "DEF", 60, null, undefined, 30 * HOUR];
  const late: Case = ["m1", "MID", 110, 100, 80, 24 * HOUR];
  const kept = played([idle, late, ["m2", "MID", 100, 110]]);
  expect(kept.chosen).toEqual({ captain: "m1", vice: "m2", loophole: { spare: "d3", line: 110 } });
  expect([kept.points, kept.kept]).toEqual([SIDE - 130 + 110 + 110, true]);
  const not = played([idle, late, ["m2", "MID", 100, 109]]);
  expect([not.points, not.kept]).toEqual([SIDE - 130 + 109 + 100, false]);
});

test("no loophole without somebody idle, or when his game has started", () => {
  const late: Case = ["m1", "MID", 110, 100, 80, 24 * HOUR];
  expect(played([late]).chosen.loophole).toBeNull();
  expect(played([late, ["d3", "DEF", 60, null, undefined, HOUR]]).chosen.loophole).toBeNull();
});

test("a captain who doesn't play gives the double to the vice-captain", () => {
  const men = usual.map(([id, slot, guess]): Going => ({
    id, slot, positions: [slot === "UTIL" ? "FWD" : slot as Line], plays: id !== "m1", guess, start: 0 }));
  const outcomes = Object.fromEntries(usual.filter(([id]) => id !== "m1").map(([id, , , real]) =>
    [id, { real: real!, ground: 80 }]));
  expect(score(RULES, 9, men, outcomes, { captain: "m1", vice: "m2", loophole: null }).points)
    .toBe(SIDE - 100 + 75 + 130);
});

/** Four rounds for a seven-man squad. Everyone plays unless `missing`; prices move. */
function season(missing: (i: number, round: number) => boolean = () => false): TradeSeason {
  const base = pool(40, 21, SMALL, 4);
  const points: Point[] = [-1, 1, 2, 3].map((after, i) => ({
    after, rounds: base.rounds.slice(i), magic: base.magic,
    players: base.players.map((p, k) => ({ ...p,
      games: p.games.slice(i).map((g) => ({ chance: 1, score: g!.score * (((k + i) % 3) / 2 + 0.5) })) })),
  }));
  const { players } = base;
  const each = <T,>(v: (i: number, round: number) => T | undefined) => Object.fromEntries([1, 2, 3, 4].map((r) =>
    [r, Object.fromEntries(players.flatMap((p, i): [string, T][] => {
      const x = v(i, r);
      return x === undefined ? [] : [[p.id, x]];
    }))]));
  return {
    season: 2025, rules: SMALL, trades: { 2: 1, 3: 2, 4: 1 }, ours: points,
    prices: each((i, r) => players[i].price + 1000 * ((i % 7) - 3) * r),
    scores: each((i, r) => (missing(i, r) ? undefined : Math.round(players[i].games[0]!.score) + r)),
    games: each((i, r): [number, number | null] => [r * 100 * HOUR, missing(i, r) ? null : 80]),
  };
}

test("the published rule is the published test's, where the new scoring has nothing to change", () => {
  const s = season();
  const was = playSeason(highs, { ...s, naive: [], plain: [] }, s.ours, SETTINGS.balanced);
  const now = playTrades(highs, s, "old", 0);
  expect(now).toMatchObject({ rounds: was.rounds, trades: was.trades, value: was.value });
  expect(was.trades).toBeGreaterThan(0);
});

test("every way of trading keeps to its trades and its money, and answers the same twice", () => {
  const s = season((i, r) => (i + r) % 5 === 0);
  for (const strategy of ["old", "c0", "c0.5"] as const) {
    const run = playTrades(highs, s, strategy, 1);
    expect(run.rounds).toHaveLength(4);
    expect(run.trades).toBeLessThanOrEqual(4);
    expect(playTrades(highs, s, strategy, 1)).toEqual(run);
  }
  expect(playTrades(highs, s, "c0", 0, 2).rounds).toHaveLength(2);
}, 30_000);

test("no choice before a round can see its scores or anything later", () => {
  const s = season();
  const later = structuredClone(s);
  for (const id of Object.keys(s.scores[3])) { later.scores[3][id] += 50; later.scores[4][id] = 1; }
  for (const id of Object.keys(s.prices[4])) later.prices[4][id] *= 3;
  const squad = startOf(highs, s, 0);
  expect(inputsFor(later, later.ours[2], 3, squad)).toEqual(inputsFor(s, s.ours[2], 3, squad));
  expect(playTrades(highs, later, "c0", 0, 2)).toEqual(playTrades(highs, s, "c0", 0, 2));
});

test("the news is who plays this round; a player with no price stays at his last one", () => {
  const s = season((i, r) => i === 0 && r === 2);
  delete s.prices[2].p001;
  const inputs = inputsFor(s, s.ours[1], 2, { slots: { p001: "MID" } });
  expect(inputs.players.find((p) => p.id === "p000")!.games.map((g) => g!.chance)).toEqual([0, 1, 1]);
  expect(inputs.players.find((p) => p.id === "p001"))
    .toMatchObject({ price: s.prices[1].p001, gain: 0, games: [null, null, null] });
});

test("noise is a steady standard normal", () => {
  const draws = Array.from({ length: 4000 }, (_, i) => noise(`CD_I${i}`, 1));
  const mean = draws.reduce((a, b) => a + b, 0) / draws.length;
  expect(Math.abs(mean)).toBeLessThan(0.05);
  expect(Math.abs(draws.reduce((t, x) => t + (x - mean) ** 2, 0) / draws.length - 1)).toBeLessThan(0.1);
  expect(noise("CD_I1", 1)).toBe(draws[1]);
  expect(noise("CD_I1", 2)).not.toBe(draws[1]);
});

/** Every season's runs, `by` season points above 47,000; the starts' differences cancel out. */
const made = (by: Record<Strategy, number[]>): Result[] => SEASONS.flatMap((year, i) => SEEDS.flatMap((seed) =>
  (Object.keys(by) as Strategy[]).map((strategy) =>
    ({ season: year, seed, strategy, points: 47_000 + by[strategy][i] + (seed - 1.5) * 200 }))));

test("verdict: money kept counts only when clearly better, in four seasons", () => {
  const old = [0, 0, 0, 0, 0];
  const c0 = [600, 700, 800, 500, 400];
  const plus = (by: number[]) => judge(made({ old, c0, "c0.5": c0.map((x, i) => x + by[i]) }));
  const clear = plus([300, 320, 280, 310, 290]);
  expect(clear).toMatchObject({ rate: 0.5, passed: true, trades: { better: 5 } });
  expect(clear.trades.mean).toBeCloseTo(900);
  expect(clear.cash.mean).toBeCloseTo(300);
  expect(clear.cash.se).toBeCloseTo(Math.sqrt(1000 / 4 / 5));
  expect(plus([2000, 10, 10, 10, 10]).rate).toBe(0);               // one big season
  expect(plus([300, 300, 300, -1, -1]).rate).toBe(0);              // three of five
});

test("verdict: passes on the mean and four seasons, with the rate chosen", () => {
  const old = [0, 0, 0, 0, 0];
  const of = (c0: number[]) => judge(made({ old, c0, "c0.5": c0.map((x) => x - 50) }));
  expect(of([100, 100, 100, 100, -50])).toMatchObject({ rate: 0, passed: true, trades: { better: 4 } });
  expect(of([900, 900, 900, -1, -1]).passed).toBe(false);
  expect(of([10, 10, 10, 10, -500]).passed).toBe(false);
  const short = made({ old, c0: old, "c0.5": old }).filter((r) => r.season !== 2023 || r.strategy !== "c0");
  expect(() => judge(short)).toThrow();
});
