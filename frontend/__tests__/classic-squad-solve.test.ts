// @vitest-environment node
import { afterEach, beforeAll, expect, test, vi } from "vitest";

import { evaluate } from "@/lib/classic-squad/evaluate";
import { coverFor, needed, solve, SolverTimeout, whyNot, type Highs } from "@/lib/classic-squad/solve";
import { alternatives, arrange, improvements, placings } from "@/lib/classic-squad/swaps";
import type { Line, Setting, Slot, Squad, SquadInputs } from "@/lib/classic-squad/types";

import { loadHighs, player, pool, RULES, SMALL } from "./classic-squad-helpers";

const BALANCED: Setting = { money: 1, elite: 0.25 };
vi.setConfig({ testTimeout: 30_000 });      // full pools take seconds on a busy machine
let highs: Highs;
beforeAll(async () => { highs = await loadHighs(); });
afterEach(() => { vi.restoreAllMocks(); });

function legal(inputs: SquadInputs, squad: Squad) {
  const byId = new Map(inputs.players.map((p) => [p.id, p]));
  const slots = Object.entries(squad.slots);
  for (const line of ["DEF", "MID", "RUC", "FWD"] as Line[]) {
    const mine = slots.filter(([, s]) => s === line);
    expect(mine).toHaveLength(inputs.rules.squad[line]);
    expect(mine.every(([id]) => byId.get(id)!.positions.includes(line))).toBe(true);
  }
  expect(slots.filter(([, s]) => s === "UTIL")).toHaveLength(1);
  expect(slots.reduce((t, [id]) => t + byId.get(id)!.price, 0)).toBeLessThanOrEqual(inputs.rules.cap);
}

/** Every legal squad of a small pool, by its full figures. */
function best(inputs: SquadInputs): number {
  const order: Slot[] = ["DEF", "DEF", "MID", "MID", "RUC", "FWD", "UTIL"];
  let top = -Infinity;
  const go = (k: number, from: number, slots: Record<string, Slot>, cost: number) => {
    if (cost > inputs.rules.cap) return;
    if (k === order.length) { top = Math.max(top, evaluate(inputs, { slots }, BALANCED).total); return; }
    inputs.players.forEach((p, i) => {
      if (p.id in slots || (order[k] === order[k - 1] && i < from)) return;
      if (order[k] === "UTIL" || p.positions.includes(order[k] as Line)) {
        go(k + 1, i, { ...slots, [p.id]: order[k] }, cost + p.price);
      }
    });
  };
  go(0, 0, {}, 0);
  return top;
}

// Seven players with one on field a line: one absence empties a line, so fixing each player's role costs far more here
// than in the real game (measured once, 2027-01-01: no single swap adds 0.1% to the 30 picked from 2027's players).
test("close to trying every squad, even in a tiny game", () => {
  const short = [1, 2, 3, 4, 5, 6].map((seed) => {
    const inputs = pool(12, seed, SMALL);
    const squad = solve(highs, inputs, BALANCED)!;
    legal(inputs, squad);
    return 1 - evaluate(inputs, squad, BALANCED).total / best(inputs);
  });
  expect(Math.max(...short)).toBeLessThan(0.05);
  expect(short.reduce((a, b) => a + b, 0) / short.length).toBeLessThan(0.015);
});

test("a full pool: legal, locks kept, ruled out players left out, and the same squad whatever the order", () => {
  const inputs = pool(300, 11, RULES);
  const limits = { locked: ["p000", "p041"], out: ["p002", "p010"] };
  const squad = solve(highs, inputs, BALANCED, limits)!;
  legal(inputs, squad);
  expect(Object.keys(squad.slots)).toEqual(expect.arrayContaining(limits.locked));
  expect(limits.out.some((id) => id in squad.slots)).toBe(false);
  expect(solve(highs, { ...inputs, players: [...inputs.players].reverse() }, BALANCED, limits)).toEqual(squad);
});

test("near: at most that many changes; empty places are filled without counting", () => {
  const inputs = pool(300, 12, RULES);
  const squad = solve(highs, inputs, { money: 0, elite: 1 })!;
  const from = Object.keys(squad.slots);
  const two = solve(highs, inputs, { money: 4, elite: 1 }, { near: { from, changes: 2 } })!;
  expect(Object.keys(two.slots).filter((id) => !from.includes(id)).length).toBeLessThanOrEqual(2);
  const filled = solve(highs, inputs, BALANCED, { near: { from: from.slice(0, 20), changes: 0 } })!;
  expect(from.slice(0, 20).every((id) => id in filled.slots)).toBe(true);
  legal(inputs, filled);
});

test("impossible locks say why", () => {
  const inputs = pool(300, 13, RULES);
  const only = (l: Line) => inputs.players.filter((p) => p.positions.join() === l).map((p) => p.id);
  const five = { locked: only("RUC").slice(0, 5) };
  expect(solve(highs, inputs, BALANCED, five)).toBeNull();
  expect(whyNot(highs, inputs, five)).toEqual({ kind: "line", line: "RUC", locked: 5, places: 3 });
  // One over in two lines: each could use the utility, both can't.
  const both = { locked: [...only("RUC").slice(0, 4), ...only("DEF").slice(0, 9)] };
  expect(whyNot(highs, inputs, both)).toEqual({ kind: "positions" });
  const withCap = (cap: number) => ({ ...inputs, rules: { ...RULES, cap } });
  const poor = withCap(1_000_000);
  const why = whyNot(highs, poor, {});
  expect(why.kind === "cap" && why.short > 0).toBe(true);
  const enough = withCap(1_000_000 + (why as { short: number }).short + 1000);
  expect(solve(highs, enough, BALANCED)).not.toBeNull();
});

test("a player comes in directly, or with a team-mate changing line", () => {
  const d = player("d", ["DEF"], 1, 50);
  const swing = player("s", ["DEF", "MID"], 1, 50);
  const m = player("m", ["MID"], 1, 50);
  const byId = new Map([d, swing, m].map((p) => [p.id, p]));
  expect(placings({ slots: { d: "DEF", s: "MID" } }, "d", m, byId)).toEqual([{ slots: { s: "DEF", m: "MID" } }]);
  expect(placings({ slots: { d: "DEF" } }, "d", m, byId)).toEqual([]);
});

test("alternatives are legal, affordable and ranked; the solver's own squad has nothing worth changing", () => {
  const inputs = pool(300, 14, RULES);
  const squad = solve(highs, inputs, BALANCED)!;
  const id = Object.keys(squad.slots)[0];
  const found = alternatives(inputs, squad, id, BALANCED);
  expect(found.length).toBeGreaterThan(0);
  found.forEach((a) => { legal(inputs, { slots: a.slots }); expect(id in a.slots).toBe(false); });
  expect(found.map((a) => a.total)).toEqual(found.map((a) => a.total).sort((a, b) => b - a));
  expect(improvements(highs, inputs, squad, BALANCED)).toEqual([]);
});

test("a poor squad gets changes of one, two and three players, each worth more", () => {
  const inputs = pool(300, 15, RULES);
  const good = Object.keys(solve(highs, inputs, BALANCED)!.slots);
  const poor = solve(highs, inputs, BALANCED, { out: good.slice(0, 12) })!;
  const found = improvements(highs, inputs, poor, BALANCED);
  expect(found.length).toBeGreaterThan(0);
  found.forEach((c, i) => {
    legal(inputs, c.squad);
    expect(c.in).toHaveLength(c.out.length);
    expect(c.total).toBeGreaterThanOrEqual(i ? found[i - 1].total + 1 : 1);
  });
});

test("changes already found are kept when time runs out on the next question", () => {
  const inputs = pool(40, 15, SMALL);
  const good = Object.keys(solve(highs, inputs, BALANCED)!.slots);
  const poor = solve(highs, inputs, BALANCED, { out: good.slice(0, 4) })!;
  const all = improvements(highs, inputs, poor, BALANCED);
  expect(all.length).toBeGreaterThan(1);
  const wanted = Object.keys(poor.slots).length - 2;                 // kept in the two-change question
  const late: Highs = { solve: (lp, options) => (new RegExp(`near: .* >= ${wanted}\\n`).test(lp)
    ? { Status: "Time limit reached", ObjectiveValue: Infinity, Columns: {} } : highs.solve(lp, options)) };
  const onCut = vi.fn();
  expect(improvements(late, inputs, poor, BALANCED, { onCut })).toEqual(all.slice(0, 1));
  expect(onCut).toHaveBeenCalled();
  onCut.mockClear();
  improvements(highs, inputs, poor, BALANCED, { onCut });
  expect(onCut).not.toHaveBeenCalled();
});

test("near can't be met when too few of the squad are candidates", () => {
  const inputs = pool(12, 1, SMALL);
  const gone = ["x1", "x2", "x3"];
  expect(solve(highs, inputs, BALANCED, { near: { from: gone, changes: 2 } })).toBeNull();
  expect(solve(highs, inputs, BALANCED, { near: { from: gone, changes: 3 } })).not.toBeNull();
  const from = Object.keys(solve(highs, inputs, BALANCED)!.slots);
  expect(solve(highs, inputs, BALANCED, { near: { from, changes: 1 }, out: from.slice(0, 2) })).toBeNull();
});

test("locks that can't be picked, and nothing wrong with the price, are said as such", () => {
  const inputs = pool(12, 1, SMALL);
  expect(whyNot(highs, inputs, { locked: ["p001", "gone", "p003"], out: ["p003"] }))
    .toEqual({ kind: "player", ids: ["gone", "p003"] });
  expect(whyNot(highs, inputs, {})).toEqual({ kind: "positions" });
});

test("too few left at a position once players are ruled out is said as such, locks or not", () => {
  const inputs = pool(40, 1, SMALL);
  const rucks = inputs.players.filter((p) => p.positions.includes("RUC")).map((p) => p.id);
  expect(whyNot(highs, inputs, { out: rucks })).toEqual({ kind: "few", line: "RUC", left: 0, places: 1 });
  const other = inputs.players.find((p) => !p.positions.includes("RUC"))!.id;
  expect(whyNot(highs, inputs, { out: rucks, locked: [other] })).toMatchObject({ kind: "few" });
});

test("running out of time isn't impossible", () => {
  const late: Highs = { solve: () => ({ Status: "Time limit reached", ObjectiveValue: Infinity, Columns: {} }) };
  const inputs = pool(12, 1, SMALL);
  expect(() => solve(late, inputs, BALANCED)).toThrow(SolverTimeout);
  expect(() => whyNot(late, inputs, {})).toThrow(SolverTimeout);
  expect(solve(highs, { ...inputs, rules: { ...SMALL, cap: 1000 } }, BALANCED)).toBeNull();
  const cutOff: Highs = { solve: (lp, options) => ({ ...highs.solve(lp, options), Status: "Time limit reached" }) };
  expect(solve(cutOff, inputs, BALANCED)).toEqual(solve(highs, inputs, BALANCED));
});

test("the passes share twenty seconds", () => {
  const inputs = pool(300, 11, RULES);
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const passes = (seconds: number) => {
    const limits: number[] = [];
    solve({ solve: (lp, options) => {
      limits.push(options!.time_limit as number);
      const result = highs.solve(lp, { ...options, time_limit: 20 });
      now += seconds * 1000;
      return result;
    } }, inputs, BALANCED);
    return limits;
  };
  expect(passes(0).length).toBeGreaterThan(2);
  expect(passes(9.75)).toEqual([20, 10.25]);             // half a second left isn't enough for another
  expect(passes(19.5)).toEqual([20]);
});

test("a caller's own budget, and whole: no squad from an answer the time cut short", () => {
  const inputs = pool(300, 11, RULES);
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const limits: number[] = [];
  const timed = (seconds: number, status?: string): Highs => ({ solve: (lp, options) => {
    limits.push(options!.time_limit as number);
    const result = highs.solve(lp, { ...options, time_limit: 20 });
    now += seconds * 1000;
    return { ...result, Status: status ?? result.Status };
  } });
  const ours = solve(timed(0), inputs, BALANCED);
  expect(solve(timed(0), inputs, BALANCED, { budget: 8, whole: true })).toEqual(ours);
  expect(limits.at(-1)).toBe(8);
  expect(() => solve(timed(0, "Time limit reached"), inputs, BALANCED, { whole: true })).toThrow(SolverTimeout);
  expect(solve(timed(7.5), inputs, BALANCED, { budget: 8 })).not.toBeNull();         // no time for the next pass
  expect(() => solve(timed(7.5), inputs, BALANCED, { budget: 8, whole: true })).toThrow(SolverTimeout);
  expect(() => whyNot(timed(0), { ...inputs, rules: { ...RULES, cap: 1000 } }, { budget: 8 })).not.toThrow();
  expect(limits.at(-1)).toBe(8);
});

test("a part-filled squad's empty places are covered as a typical player's would be", () => {
  const inputs = pool(12, 1, SMALL);
  const empty = coverFor(inputs, { DEF: [], MID: [], RUC: [], FWD: [] });
  expect(empty.bench.DEF).toEqual([needed([0.88], 1)[0]]);
  expect(empty.utility).toBeGreaterThan(0);
});

/** A full small squad with two stars in defence, though one could play in the midfield for a 30-point player. */
function misplaced(extra: ReturnType<typeof player>[] = []): { inputs: SquadInputs; wrong: Squad } {
  const players = [player("d", ["DEF"], 500_000, 90, {}, 1, 8), player("f", ["FWD"], 500_000, 60, {}, 1, 8),
    player("m1", ["DEF", "MID"], 500_000, 30, {}, 1, 8), player("m2", ["MID"], 500_000, 20, {}, 1, 8),
    player("r", ["RUC"], 500_000, 70, {}, 1, 8), player("star", ["DEF", "MID"], 500_000, 100, {}, 1, 8),
    player("u", ["MID"], 500_000, 10, {}, 1, 8), ...extra];
  return { inputs: { ...pool(0, 1, SMALL), players },
    wrong: { slots: { d: "DEF", star: "DEF", m1: "MID", m2: "MID", r: "RUC", f: "FWD", u: "UTIL" } } };
}

test("players in the wrong places are put right, which isn't a change", () => {
  const { inputs, wrong } = misplaced([player("worse", ["FWD"], 500_000, 5, {}, 1, 8)]);
  const right = arrange(highs, inputs, wrong, BALANCED);
  legal(inputs, right);
  expect(right.slots).toMatchObject({ star: "MID", m1: "DEF", d: "DEF" });
  expect(Object.keys(right.slots).sort()).toEqual(Object.keys(wrong.slots).sort());
  expect(arrange(highs, inputs, right, BALANCED)).toBe(right);
  expect(improvements(highs, inputs, wrong, BALANCED)).toEqual([]);
});

test("changes to a misplaced squad are measured from its best places", () => {
  const { inputs, wrong } = misplaced([player("better", ["FWD"], 500_000, 75, {}, 1, 8)]);
  const found = improvements(highs, inputs, wrong, BALANCED);
  expect(found.map((c) => c.in)).toEqual([["better"]]);
  expect(found[0].out).toHaveLength(1);
  expect(found[0].total).toBeCloseTo(15);                // not the 70 that moving the star gains
});

test("a squad that isn't full is left as it is", () => {
  const { inputs, wrong } = misplaced();
  const part: Squad = { slots: Object.fromEntries(Object.entries(wrong.slots).slice(0, 6)) };
  expect(arrange(highs, inputs, part, BALANCED)).toBe(part);
  expect(improvements(highs, inputs, part, BALANCED)).toEqual([]);
});
