import { act, renderHook } from "@testing-library/react";
import { StrictMode, useEffect } from "react";
import { afterEach, expect, test, vi } from "vitest";

import { createSolver, useSolver } from "@/components/classic/use-solver";
import { answer } from "@/lib/classic-squad/answer";
import { better } from "@/lib/classic-squad/better";
import { evaluate } from "@/lib/classic-squad/evaluate";
import type { Answer, Ask } from "@/lib/classic-squad/messages";
import { solve, SolverTimeout, type Highs } from "@/lib/classic-squad/solve";
import { improvements } from "@/lib/classic-squad/swaps";
import { bestSwaps, tidy } from "@/lib/classic-squad/tidy";
import { suggest } from "@/lib/classic-squad/trades";
import type { Slot, Squad } from "@/lib/classic-squad/types";

import { loadHighs, pool, SMALL } from "./classic-squad-helpers";

vi.setConfig({ testTimeout: 30_000 });      // solves take seconds on a busy machine
const setting = { money: 1, elite: 0.25 };
const inputs = pool(40, 3, SMALL);
const squad = { slots: {} };
const SOLVE: Ask = { kind: "solve", inputs, setting, limits: {} };
const SWAPS: Ask = { kind: "swaps", inputs, squad, setting, out: [], locked: [] };

class FakeWorker {
  static made: FakeWorker[] = [];
  asked: Ask[] = [];
  ended = false;
  onmessage: ((e: { data: Answer }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { FakeWorker.made.push(this); }
  postMessage(a: Ask) { this.asked.push(a); }
  terminate() { this.ended = true; }
}
const made = () => FakeWorker.made;
afterEach(() => { FakeWorker.made = []; vi.unstubAllGlobals(); });

function solver() {
  const busy: boolean[] = [];
  const s = createSolver(() => new FakeWorker() as unknown as Worker, (b) => busy.push(b));
  const answers: [string, Answer][] = [];
  const ask = (name: string, a: Ask) => { void s.ask(a).then((x) => answers.push([name, x])); };
  return { s, ask, answers, busy: () => busy.at(-1) };
}
const settle = () => new Promise((r) => setTimeout(r));
const A: Answer = { squad: { slots: { a: "DEF" } } };
const B: Answer = { swaps: {} };

test("one question at a time, in order, on one worker started by the first", async () => {
  const { ask, answers, busy } = solver();
  expect(made()).toHaveLength(0);
  ask("solve", SOLVE); ask("swaps", SWAPS);
  expect(made()[0].asked).toEqual([SOLVE]);
  made()[0].onmessage!({ data: A });
  expect(made()[0].asked).toEqual([SOLVE, SWAPS]);
  expect(busy()).toBe(true);
  made()[0].onmessage!({ data: B });
  await settle();
  expect(answers).toEqual([["solve", A], ["swaps", B]]);
  expect(busy()).toBe(false);
  expect(made()).toHaveLength(1);
});

test("a newer question of the kind being worked on ends the worker; the old answer never arrives", async () => {
  const { ask, answers } = solver();
  ask("old", SOLVE); ask("swaps", SWAPS); ask("new", SOLVE);
  expect(made()[0].ended).toBe(true);
  made()[0].onmessage!({ data: A });                       // sent before it was ended
  expect(made()[1].asked).toEqual([SWAPS]);                // asked earlier than the new solve
  made()[1].onmessage!({ data: B });
  made()[1].onmessage!({ data: A });
  await settle();
  expect(answers).toEqual([["swaps", B], ["new", A]]);
});

test("a newer question replaces one still waiting, without a new worker", () => {
  const { ask } = solver();
  ask("solve", SOLVE); ask("old", SWAPS);
  const later = { ...SWAPS, out: ["x"] } as Ask;
  ask("new", later);
  made()[0].onmessage!({ data: A });
  expect(made()).toHaveLength(1);
  expect(made()[0].asked).toEqual([SOLVE, later]);
});

test("a worker that breaks fails its question; the next gets a new worker", async () => {
  const { ask, answers } = solver();
  ask("solve", SOLVE); ask("swaps", SWAPS);
  made()[0].onerror!();
  made()[1].onmessage!({ data: B });
  await settle();
  expect(answers).toEqual([["solve", { failed: "load" }], ["swaps", B]]);
});

test("a worker that can't be started fails every question waiting", async () => {
  const s = createSolver(() => { throw new Error("no workers here"); }, () => {});
  expect(await Promise.all([s.ask(SOLVE), s.ask(SWAPS)])).toEqual([{ failed: "load" }, { failed: "load" }]);
});

test("closed: the worker ends, and nothing is answered or started", async () => {
  const { s, ask, answers, busy } = solver();
  ask("solve", SOLVE);
  s.close();
  expect(made()[0].ended).toBe(true);
  made()[0].onmessage!({ data: A });
  ask("late", SOLVE);
  await settle();
  expect(answers).toEqual([]);
  expect(busy()).toBe(false);
  expect(made()).toHaveLength(1);
});

test("the hook: asks made on mount survive React's second mount, and leaving ends the worker", async () => {
  vi.stubGlobal("Worker", FakeWorker);
  const { result, unmount } = renderHook(() => {
    const s = useSolver();
    const { ask } = s;
    useEffect(() => { void ask(SOLVE); }, [ask]);
    return s;
  }, { wrapper: StrictMode });
  expect(made()).toHaveLength(2);                          // mounted twice
  expect(made().map((w) => w.ended)).toEqual([true, false]);
  expect(result.current.busy).toBe(true);
  act(() => made()[1].onmessage!({ data: A }));
  expect(result.current.busy).toBe(false);
  unmount();
  expect(made()[1].ended).toBe(true);
});

test("each question's answer, loading the solver only when it is needed", async () => {
  const highs = await loadHighs();
  const load = vi.fn(async () => highs);
  const ours = tidy(inputs, solve(highs, inputs, setting)!, setting, {});
  expect(await answer({ ...SWAPS, squad: ours } as Ask, load))
    .toEqual({ swaps: bestSwaps(inputs, ours, setting, [], []) });
  expect(load).not.toHaveBeenCalled();
  expect(await answer(SOLVE, load)).toEqual({ squad: ours });
  expect(await answer({ kind: "arrange", inputs, squad: ours, setting }, load)).toHaveProperty("squad");
  expect(await answer({ kind: "improve", inputs, squad: ours, setting, limits: {} }, load)).toHaveProperty("changes");
  expect(await answer({ ...SOLVE, limits: { locked: ["gone"] } } as Ask, load))
    .toEqual({ impossible: { kind: "player", ids: ["gone"] } });
  const late: Highs = { solve: () => ({ Status: "Time limit reached", ObjectiveValue: Infinity, Columns: {} }) };
  expect(await answer(SOLVE, async () => late)).toEqual({ failed: "timeout" });
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await answer(SOLVE, async () => { throw new Error("no wasm"); })).toEqual({ failed: "load" });
  expect(said).not.toHaveBeenCalled();                     // whoever loads it says so
  const bug = new Error("a bug");
  expect(await answer(SOLVE, async () => ({ solve: () => { throw bug; } }))).toEqual({ failed: "load" });
  expect(said).toHaveBeenCalledExactlyOnceWith(bug);
  said.mockRestore();
});

const IMPROVE: Ask = { kind: "improve", inputs, squad, setting, limits: {} };

test("improve gives way to any other question, then is started again and answered", async () => {
  const { ask, answers } = solver();
  ask("improve", IMPROVE);
  ask("solve", SOLVE);
  expect(made()[0].ended).toBe(true);
  expect(made()[1].asked).toEqual([SOLVE]);
  ask("swaps", SWAPS);                                         // asked after improve, answered before it
  made()[1].onmessage!({ data: A });
  made()[1].onmessage!({ data: B });
  expect(made()[1].asked).toEqual([SOLVE, SWAPS, IMPROVE]);
  made()[1].onmessage!({ data: { changes: [] } });
  await settle();
  expect(answers.map(([name]) => name)).toEqual(["solve", "swaps", "improve"]);
});

test("trades give way to any other question, then are started again and answered", async () => {
  const { ask, answers } = solver();
  const trades: Ask = { kind: "trades", inputs, squad, setting, ask: { count: 2, locked: [], out: [] }, limits: {} };
  ask("trades", trades);
  ask("arrange", { kind: "arrange", inputs, squad, setting });
  expect(made()[0].ended).toBe(true);
  expect(made()[1].asked.map((a) => a.kind)).toEqual(["arrange"]);
  made()[1].onmessage!({ data: A });
  expect(made()[1].asked[1]).toEqual(trades);
  made()[1].onmessage!({ data: { trades: { best: null, fewer: null, others: [] } } });
  await settle();
  expect(answers.map(([name]) => name)).toEqual(["arrange", "trades"]);
});

test("a dropped question lets the next one start", async () => {
  const { s, ask, answers, busy } = solver();
  ask("solve", SOLVE); ask("swaps", SWAPS);
  s.drop("solve");
  expect(made()[0].ended).toBe(true);
  expect(made()[1].asked).toEqual([SWAPS]);
  made()[1].onmessage!({ data: B });
  await settle();
  expect(answers).toEqual([["swaps", B]]);
  expect(busy()).toBe(false);
});

const total = (s: { slots: Record<string, Slot> }) => evaluate(inputs, s, setting).total;
/** A full, legal squad with several better ones near it. */
const poor = (highs: Highs) => {
  const good = Object.keys(solve(highs, inputs, setting)!.slots);
  return solve(highs, inputs, setting, { out: good.slice(0, 4) })!;
};

test("better goes on until improve finds nothing; locks and players ruled out hold, and it repeats", async () => {
  const highs = await loadHighs();
  const from = poor(highs);
  const ids = Object.keys(solve(highs, inputs, setting)!.slots);
  const limits = { locked: [Object.keys(from.slots)[0]], out: [ids[0]] };
  const to = better(highs, inputs, from, setting, limits);
  expect(total(to)).toBeGreaterThan(total(from) + 1);
  expect(improvements(highs, inputs, to, setting, limits)).toEqual([]);
  expect(Object.keys(to.slots)).toContain(limits.locked[0]);
  expect(Object.keys(to.slots)).not.toContain(limits.out[0]);
  expect(better(highs, inputs, from, setting, limits)).toEqual(to);
  expect(better(highs, inputs, to, setting, limits)).toBe(to);
});

test("better with its time cut short: what it had, or an error where the answer would be kept", async () => {
  const highs = await loadHighs();
  const from = poor(highs);
  const late: Highs = { solve: () => ({ Status: "Time limit reached", ObjectiveValue: Infinity, Columns: {} }) };
  expect(better(late, inputs, from, setting, {})).toBe(from);
  expect(() => better(late, inputs, from, setting, { whole: true })).toThrow(SolverTimeout);
  expect(better(highs, inputs, from, setting, { budget: 0.5 })).toBe(from);
  expect(() => better(highs, inputs, from, setting, { budget: 0.5, whole: true })).toThrow(SolverTimeout);
});

test("a check the time cut short says so: never that nothing is worth changing", async () => {
  const highs = await loadHighs();
  const best = better(highs, inputs, tidy(inputs, solve(highs, inputs, setting)!, setting, {}), setting);
  const ask = (kind: "better" | "improve", squad: Squad): Ask => ({ kind, inputs, squad, setting, limits: {} });
  expect(await answer(ask("better", best), async () => highs)).toEqual({ squad: best });
  expect(await answer(ask("improve", best), async () => highs)).toEqual({ changes: [] });
  // Stopped with nothing, and stopped with a squad it hadn't shown to be the best.
  const late: Highs = { solve: () => ({ Status: "Time limit reached", ObjectiveValue: Infinity, Columns: {} }) };
  const unsure: Highs = { solve: (lp, o) => ({ ...highs.solve(lp, o), Status: "Time limit reached" }) };
  for (const slow of [late, unsure]) {
    expect(await answer(ask("better", best), async () => slow)).toEqual({ squad: best, cut: true });
    expect(await answer(ask("improve", best), async () => slow)).toEqual({ failed: "timeout" });
  }
});

test("trades: answered as suggest gives them, and a look the time cut short says so", async () => {
  const highs = await loadHighs();
  const from = poor(highs);
  const ask: Ask = { kind: "trades", inputs, squad: from, setting, ask: { count: 2, locked: [], out: [] }, limits: {} };
  const trades = suggest(highs, inputs, from, setting, ask.ask);
  expect(trades.best).not.toBeNull();
  expect(await answer(ask, async () => highs)).toEqual({ trades });
  const unsure: Highs = { solve: (lp, o) => ({ ...highs.solve(lp, o), Status: "Time limit reached" }) };
  expect(await answer(ask, async () => unsure)).toEqual({ trades, cut: true });
  const late: Highs = { solve: () => ({ Status: "Time limit reached", ObjectiveValue: Infinity, Columns: {} }) };
  expect(await answer(ask, async () => late)).toEqual({ failed: "timeout" });
});

test("our squad is never one that improve can beat; a quick answer leaves that to a second question", async () => {
  const highs = await loadHighs();
  const load = async () => highs;
  for (const seed of [3, 4, 5, 6]) {
    const some = pool(60, seed, SMALL);
    const ask: Ask = { kind: "solve", inputs: some, setting, limits: {} };
    const full = await answer(ask, load) as { squad: { slots: Record<string, Slot> } };
    expect(improvements(highs, some, full.squad, setting)).toEqual([]);
    const quick = await answer({ ...ask, quick: true }, load) as typeof full;
    expect(quick.squad).toEqual(tidy(some, solve(highs, some, setting)!, setting, {}));
    expect(await answer({ kind: "better", inputs: some, squad: quick.squad, setting, limits: {} }, load)).toEqual(full);
  }
});
