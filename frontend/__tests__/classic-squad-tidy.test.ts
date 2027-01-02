// @vitest-environment node
import { beforeAll, expect, test, vi } from "vitest";

import { evaluate } from "@/lib/classic-squad/evaluate";
import { solve, type Highs } from "@/lib/classic-squad/solve";
import { alternatives } from "@/lib/classic-squad/swaps";
import { bestSwaps, tidy } from "@/lib/classic-squad/tidy";
import { LINES, type Setting, type Squad, type SquadInputs } from "@/lib/classic-squad/types";

import { loadHighs, pool, RULES, SMALL } from "./classic-squad-helpers";

const BALANCED: Setting = { money: 1, elite: 0.25 };
vi.setConfig({ testTimeout: 30_000 });
let highs: Highs;
beforeAll(async () => { highs = await loadHighs(); });

/** Random players with byes: some miss a round, and rounds 3 and 4 count only the best 18. */
function withByes(seed: number): SquadInputs {
  const inputs = pool(300, seed, { ...RULES, byeRounds: [3, 4] });
  return { ...inputs, players: inputs.players.map((p, i) =>
    ({ ...p, games: p.games.map((g, r) => ((r === 2 || r === 3) && i % 3 === r - 2 ? null : g)) })) };
}

/** A legal squad well short of the best: the solver's, without its first picks. */
function poor(inputs: SquadInputs): Squad {
  const good = Object.keys(solve(highs, inputs, BALANCED)!.slots);
  return solve(highs, inputs, BALANCED, { out: good.slice(0, 12) })!;
}

function sameAsSlow(inputs: SquadInputs, squad: Squad, out: string[] = [], setting = BALANCED) {
  const quick = bestSwaps(inputs, squad, setting, out, []);
  expect(Object.keys(quick).sort()).toEqual(Object.keys(squad.slots).sort());
  for (const [id, best] of Object.entries(quick)) {
    const slow = alternatives(inputs, squad, id, setting, out)[0];
    expect(best).toEqual(slow ? { id: slow.id, total: slow.total, points: slow.points, money: slow.money } : null);
  }
}

test("each player's best swap is the slow way's, byes and a full search of places included", () => {
  for (const seed of [21, 22]) {
    const inputs = withByes(seed);
    sameAsSlow(inputs, solve(highs, inputs, BALANCED)!);
    sameAsSlow(inputs, poor(inputs), ["p001", "p007"], { money: 4, elite: 1 });
  }
});

test("a squad with empty places, and one nobody can be afforded for", () => {
  const inputs = withByes(23);
  const squad = solve(highs, inputs, BALANCED)!;
  const part: Squad = { slots: Object.fromEntries(Object.entries(squad.slots).slice(0, 12)) };
  sameAsSlow(inputs, part);
});

test("over the cap: anyone no dearer than the player leaving, so the overrun never grows", () => {
  const inputs = withByes(23);
  const squad = solve(highs, inputs, BALANCED)!;
  const price = new Map(inputs.players.map((p) => [p.id, p.price]));
  const cost = Object.keys(squad.slots).reduce((t, id) => t + price.get(id)!, 0);
  const over = { ...inputs, rules: { ...inputs.rules, cap: cost - 200_000 } };
  sameAsSlow(over, squad);
  const ids = Object.keys(squad.slots);
  const list = ids.flatMap((id) => alternatives(over, squad, id, BALANCED).map((a) => ({ id, a })));
  expect(list.every(({ id, a }) => price.get(a.id)! <= price.get(id)! && a.money >= 0)).toBe(true);
  expect(list.some(({ a }) => a.money < 200_000)).toBe(true);            // not only who would end the overrun
  const cheapest = Math.min(...price.values());
  const broke = { ...over,
    players: inputs.players.map((p) => (p.id in squad.slots ? { ...p, price: cheapest - 1 } : p)),
    rules: { ...inputs.rules, cap: 1 } };
  expect(Object.values(bestSwaps(broke, squad, BALANCED, [], [])).every((b) => b === null)).toBe(true);
});

test("locked players have no swap, and neither has one no longer listed", () => {
  const inputs = pool(40, 3, SMALL);
  const squad = solve(highs, inputs, BALANCED)!;
  const [locked, gone] = Object.keys(squad.slots);
  const left = { ...inputs, players: inputs.players.filter((p) => p.id !== gone) };
  const found = bestSwaps(left, squad, BALANCED, [], [locked]);
  expect(found[locked]).toBeNull();
  expect(found[gone]).toBeNull();
});

test("tidied: no swap left adds more than 0.05, locks stay, the cap and the lines hold, the same every time", () => {
  const inputs = withByes(24);
  const start = poor(inputs);
  const locked = Object.keys(start.slots).slice(0, 5);
  const out = ["p001", "p002"];
  const done = tidy(inputs, start, BALANCED, { locked, out });
  const before = evaluate(inputs, start, BALANCED).total;
  const after = evaluate(inputs, done, BALANCED);
  expect(after.total).toBeGreaterThan(before + 0.05);
  expect(after.cost).toBeLessThanOrEqual(inputs.rules.cap);
  expect(locked.every((id) => id in done.slots)).toBe(true);
  expect(out.some((id) => id in done.slots && !(id in start.slots))).toBe(false);
  const byId = new Map(inputs.players.map((p) => [p.id, p]));
  for (const line of LINES) {
    const mine = Object.entries(done.slots).filter(([, s]) => s === line);
    expect(mine).toHaveLength(inputs.rules.squad[line]);
    expect(mine.every(([id]) => byId.get(id)!.positions.includes(line))).toBe(true);
  }
  const left = Object.values(bestSwaps(inputs, done, BALANCED, out, locked)).map((b) => b?.total ?? -1);
  expect(Math.max(...left)).toBeLessThanOrEqual(0.05);
  expect(tidy(inputs, start, BALANCED, { locked, out })).toEqual(done);
  expect(tidy({ ...inputs, players: [...inputs.players].reverse() }, start, BALANCED, { locked, out })).toEqual(done);
});

test("a limit's own cap is used, and a squad held to a few changes is left alone", () => {
  const inputs = withByes(25);
  const start = poor(inputs);
  const cap = evaluate(inputs, start, BALANCED).cost;
  expect(evaluate(inputs, tidy(inputs, start, BALANCED, { cap }), BALANCED).cost).toBeLessThanOrEqual(cap);
  expect(tidy(inputs, start, BALANCED, { near: { from: Object.keys(start.slots), changes: 1 } })).toBe(start);
});
