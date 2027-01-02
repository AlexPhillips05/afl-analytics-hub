// @vitest-environment node
import { beforeAll, expect, test } from "vitest";

import { playSeason, roundScore, type PastSeason, type Point } from "@/lib/classic-squad/play";
import { solve, type Highs } from "@/lib/classic-squad/solve";

import { loadHighs, pool, SMALL } from "./classic-squad-helpers";

let highs: Highs;
beforeAll(async () => { highs = await loadHighs(); });

const man = (id: string, slot: string, guess: number, real: number, positions = [slot]) =>
  ({ id, slot, guess, real, positions }) as Parameters<typeof roundScore>[2][number];

test("a round: the side is picked on what was expected, the captain too, and the utility fills a hole", () => {
  const men = [man("d1", "DEF", 80, 10), man("d2", "DEF", 60, 120), man("m1", "MID", 90, 70), man("f1", "FWD", 50, 40),
    man("u1", "UTIL", 30, 55, ["RUC"])];
  expect(roundScore(SMALL, 1, men)).toBe(10 + 70 + 40 + 55 + 70);
  expect(roundScore({ ...SMALL, byeRounds: [1], byeBest: 2 }, 1, men)).toBe(70 + 55 + 70);
});

/** Four rounds for a seven-man squad, real scores that swing and prices that never move. */
function steady(): PastSeason {
  const base = pool(40, 21, SMALL, 4);
  const points: Point[] = [-1, 1, 2, 3].map((after, i) => ({
    after, rounds: base.rounds.slice(i), magic: base.magic,
    players: base.players.map((p, k) => ({ ...p, gain: 0,
      games: p.games.slice(i).map((g) => ({ ...g!, score: g!.score * (((k + i) % 3) / 2 + 0.5) })) })),
  }));
  const each = (v: (p: (typeof base.players)[number]) => number) =>
    Object.fromEntries([1, 2, 3, 4].map((r) => [r, Object.fromEntries(base.players.map((p) => [p.id, v(p)]))]));
  return { season: 2025, rules: SMALL, trades: { 2: 1, 3: 1, 4: 1 }, prices: each((p) => p.price),
    scores: each((p) => Math.round(p.games[0]!.score)), ours: points, naive: points, plain: points };
}

test("a season: never over the trades allowed, never over its money, and steady prices keep the cap's value", () => {
  const season = steady();
  const got = playSeason(highs, season, season.ours, { money: 1, elite: 1 });
  expect(got.rounds).toHaveLength(4);
  expect(got.points).toBe(got.rounds.reduce((a, b) => a + b, 0));
  expect(got.trades).toBeGreaterThan(0);
  expect(got.trades).toBeLessThanOrEqual(3);
  expect(got.value).toBe(SMALL.cap);
});

test("a player who loses his price keeps the last one he had", () => {
  const season = steady();
  const first = season.ours[0];
  const picked = solve(highs, { rules: SMALL, rounds: first.rounds, magic: first.magic, players: first.players },
    { money: 1, elite: 1 })!;
  for (const id of Object.keys(picked.slots)) {
    for (const round of [2, 3, 4]) delete season.prices[round][id];
  }
  expect(playSeason(highs, season, season.ours, { money: 1, elite: 1 }).value).toBe(SMALL.cap);
});
