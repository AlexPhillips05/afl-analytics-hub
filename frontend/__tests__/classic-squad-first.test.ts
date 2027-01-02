// @vitest-environment node
import { beforeAll, beforeEach, expect, test, vi } from "vitest";

import type { ClassicSquadBoard } from "@/lib/api";
import { firstSquad } from "@/lib/classic-squad/first";
import type { Highs } from "@/lib/classic-squad/solve";
import { SETTINGS } from "@/lib/classic-squad/value";

import { pool, SMALL } from "./classic-squad-helpers";

// Next's data cache: keeps what the function returns, nothing when it throws.
const { kept, loader, options } = vi.hoisted(() => ({
  kept: new Map<string, unknown>(), loader: vi.fn(), options: [] as unknown[],
}));
vi.mock("next/cache", () => ({ unstable_cache: (f: () => Promise<unknown>, key: string[], o: unknown) => async () => {
  options.push(o);
  const k = key.join();
  if (!kept.has(k)) kept.set(k, await f());
  return kept.get(k);
} }));
vi.mock("highs", () => ({ default: loader }));

let highs: Highs;
beforeAll(async () => {
  highs = await (await vi.importActual<{ default: () => Promise<Highs> }>("highs")).default();
});
beforeEach(() => {
  kept.clear();
  loader.mockReset().mockImplementation(async () => highs);
  vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
});

const inputs = pool(40, 3, SMALL);
const board: ClassicSquadBoard = {
  season: 2027, round: -1, as_at: "2027-01-01T00:00:00Z", old: false,
  rules: { cap: SMALL.cap, squad: SMALL.squad, field: SMALL.field, bye_rounds: [], bye_best: 18 },
  rounds: inputs.rounds, ahead: 6, magic: 10_000, magic_ahead: [], sheets: [], fixtures: {},
  players: inputs.players.map((p) => ({ player_id: p.id, name: p.id, team: "Geelong", positions: p.positions,
    price: p.price, avg: null, recent: [], gain: p.gain,
    games: p.games.map((g) => g && [g.chance, g.score]) })),
};

test("solved once, whatever order the players come in; again when a figure or the setting changes", async () => {
  const first = await firstSquad(board);
  expect(first!.final).toBe(true);
  expect(Object.keys(first!.squad.slots)).toHaveLength(7);
  const later = { ...board, as_at: "2027-01-02T00:00:00Z", players: [...board.players].reverse() };
  expect(await firstSquad(later)).toEqual(first);
  expect(loader).toHaveBeenCalledTimes(1);
  await firstSquad({ ...board, players: board.players.map((p, i) => (i ? p : { ...p, gain: 1 })) });
  expect(loader).toHaveBeenCalledTimes(2);
  const ours = { ...SETTINGS.balanced };
  try {
    SETTINGS.balanced.money = 2;
    await firstSquad(board);
  } finally { Object.assign(SETTINGS.balanced, ours); }
  expect(loader).toHaveBeenCalledTimes(3);
});

test.each<[string, () => Promise<Highs>]>([
  ["not loaded", async () => { throw new Error("no wasm"); }],
  ["broken", async () => ({ solve: () => { throw new Error("out of memory"); } })],
  ["out of time with nothing", async () => ({ solve: () =>
    ({ Status: "Time limit reached", ObjectiveValue: Infinity, Columns: {} }) })],
  ["cut off with a squad", async () => ({ solve: (lp, options) =>
    ({ ...highs.solve(lp, options), Status: "Time limit reached" }) })],
])("%s: null, said in the log, and kept for six hours", async (_, bad) => {
  loader.mockImplementationOnce(bad);
  expect(await firstSquad(board)).toBeNull();
  expect(console.error).toHaveBeenCalled();
  expect(await firstSquad(board)).toBeNull();
  expect(loader).toHaveBeenCalledTimes(1);
  expect(options.at(-1)).toEqual({ revalidate: 6 * 60 * 60 });
  kept.clear();                                             // six hours on
  expect(await firstSquad(board)).not.toBeNull();
});

test.each<[string, (lp: string, options: object) => ReturnType<Highs["solve"]>]>([
  ["cut off", () => ({ Status: "Time limit reached", ObjectiveValue: Infinity, Columns: {} })],
  ["broken", () => { throw new Error("out of memory"); }],
])("the check %s: the solved squad, not final, kept and said in the log", async (_, bad) => {
  // The check's questions are the ones that hold the squad to a few changes.
  loader.mockImplementation(async () => ({
    solve: (lp: string, o: never) => (/near: /.test(lp) ? bad(lp, o) : highs.solve(lp, o)) }));
  const first = await firstSquad(board);
  expect(first!.final).toBe(false);
  expect(Object.keys(first!.squad.slots)).toHaveLength(7);
  expect(console.error).toHaveBeenCalled();
  expect(await firstSquad(board)).toEqual(first);
  expect(loader).toHaveBeenCalledTimes(1);
});

test("a board that can't be read is null too, and no page waits more than eight seconds", async () => {
  expect(await firstSquad({ ...board, players: null as never })).toBeNull();
  const times: number[] = [];
  loader.mockImplementation(async () => ({ solve: (lp: string, options: { time_limit: number }) => {
    times.push(options.time_limit);
    return highs.solve(lp, options);
  } }));
  await firstSquad(board);
  expect(times[0]).toBeGreaterThan(7);
  expect(Math.max(...times)).toBeLessThanOrEqual(8);
});
