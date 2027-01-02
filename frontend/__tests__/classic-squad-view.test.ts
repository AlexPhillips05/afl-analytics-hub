import { expect, test } from "vitest";

import type { ClassicSquadBoard, ClassicSquadPlayer } from "@/lib/api";
import { squadCsv } from "@/lib/classic-squad/csv";
import { evaluate } from "@/lib/classic-squad/evaluate";
import { toInputs } from "@/lib/classic-squad/inputs";
import { emptyState, type SquadState } from "@/lib/classic-squad/state";
import type { Best } from "@/lib/classic-squad/tidy";
import type { Slot, Squad } from "@/lib/classic-squad/types";
import { SETTINGS } from "@/lib/classic-squad/value";
import { type Box, loopholeRound, openPlaces, rows, runners } from "@/lib/classic-squad/view";
import { parseCsv } from "@/lib/draft/csv";

type Games = ClassicSquadPlayer["games"];
const ROUNDS = [1, 2, 3, 4, 5, 6, 7, 8];
const flat = (score: number, chance = 1): Games => ROUNDS.map(() => [chance, score]);
const player = (id: string, positions: string[], score: number,
                over: Partial<ClassicSquadPlayer> = {}): ClassicSquadPlayer => ({
  player_id: id, name: `Sam ${id}`, team: "Geelong", positions, price: 500_000, avg: score, recent: [],
  gain: 10_000, games: flat(score), ...over,
});
const fixture = (opponent: string, home: boolean) => ROUNDS.map(() => ({ opponent, home }));

/** The real squad's shape, so the rows of 3 / 4 / 2 / 3 show. */
const board = (players: ClassicSquadPlayer[], over: Partial<ClassicSquadBoard> = {}): ClassicSquadBoard => ({
  season: 2027, round: -1, as_at: "2027-03-01T00:00:00Z", old: false,
  rules: { cap: 18_400_000, squad: { DEF: 8, MID: 10, RUC: 3, FWD: 8 }, field: { DEF: 6, MID: 8, RUC: 2, FWD: 6 },
    bye_rounds: [], bye_best: 18 },
  rounds: ROUNDS, ahead: 6, magic: 10_000, magic_ahead: ROUNDS.map(() => 10_000), sheets: [],
  fixtures: { Geelong: fixture("Footscray", true), Adelaide: fixture("Port Adelaide", false) }, players, ...over,
});
function view(b: ClassicSquadBoard, slots: Squad["slots"], state: Partial<SquadState> = {},
              swaps: Record<string, Best | null> | null = null, at = 0) {
  const s = { ...emptyState, ...state };
  const inputs = toInputs(b, s.edits);
  return rows(b, inputs, { slots }, s, evaluate(inputs, { slots }, SETTINGS[s.setting], undefined, s.captains), swaps, at);
}
const ids = (boxes: (Box | null)[]) => boxes.map((b) => b?.id ?? null);
const best = (total: number): Best => ({ id: "x", total, points: total, money: 0 });

test("a full line: the best on field in rows, the rest on the interchange, ties by id, in any order of entry", () => {
  const scores: [string, number][] = [
    ["h", 20], ["c", 80], ["a", 80], ["b", 90], ["d", 70], ["g", 30], ["e", 60], ["f", 50],
  ];
  const b = board(scores.map(([id, s]) => player(id, ["DEF"], s)));
  const slots = (order: string[]) => Object.fromEntries(order.map((id): [string, Slot] => [id, "DEF"]));
  const there = view(b, slots(["h", "c", "a", "b", "d", "g", "e", "f"]));
  expect(there.lines[0].field.map(ids)).toEqual([["b", "a", "c"], ["d", "e", "f"]]);
  expect(ids(there.lines[0].bench)).toEqual(["g", "h"]);
  expect(view(b, slots(["f", "e", "g", "d", "b", "a", "c", "h"]))).toEqual(there);
});

test("order counts the chance of playing and the next six rounds only", () => {
  const late: Games = flat(50).map((g, i) => (i < 6 ? g : [1, 200]));
  const b = board([player("late", ["RUC"], 50, { games: late }),
    player("doubt", ["RUC"], 100, { games: flat(100, 0.55) }),
    player("unlikely", ["RUC"], 120, { games: flat(120, 0.1) })]);
  expect(ids(view(b, { late: "RUC", doubt: "RUC", unlikely: "RUC" }).lines[2].field.flat())).toEqual(["doubt", "late"]);
});

test("a part-built squad: every place is there, the empty ones last", () => {
  const b = board([player("m", ["MID"], 50), player("f", ["FWD"], 60)]);
  const { lines, utility, gone } = view(b, { m: "MID", f: "FWD" });
  expect(lines.map((l) => l.field.map((r) => r.length))).toEqual([[3, 3], [4, 4], [2], [3, 3]]);
  expect(lines.map((l) => l.bench.length)).toEqual([2, 2, 1, 2]);
  expect(ids(lines[1].field[0])).toEqual(["m", null, null, null]);
  expect(utility).toBeNull();
  expect(gone).toEqual([]);
});

test("open places, line by line, the utility last", () => {
  const rules = { squad: { DEF: 2, MID: 2, RUC: 1, FWD: 1 } };
  expect(openPlaces(rules, { slots: {} })).toEqual(["DEF", "DEF", "MID", "MID", "RUC", "FWD", "UTIL"]);
  expect(openPlaces(rules, { slots: { a: "DEF", b: "RUC", c: "UTIL" } })).toEqual(["DEF", "MID", "MID", "FWD"]);
  const full: Squad = { slots: { a: "DEF", b: "DEF", c: "MID", d: "MID", e: "RUC", f: "FWD", g: "UTIL" } };
  expect(openPlaces(rules, full)).toEqual([]);
});

test("a player with two positions is drawn where he sits, showing both", () => {
  const b = board([player("dm", ["DEF", "MID"], 80), player("mf", ["MID", "FWD"], 70)]);
  const { lines, utility } = view(b, { dm: "MID", mf: "UTIL" });
  expect(ids(lines[0].field.flat())).toEqual([null, null, null, null, null, null]);
  expect(lines[1].field[0][0]).toMatchObject({ id: "dm", slot: "MID", positions: ["DEF", "MID"] });
  expect(utility).toMatchObject({ id: "mf", slot: "UTIL", positions: ["MID", "FWD"] });
});

test("what a box says", () => {
  const b = board([player("dog", ["RUC"], 90, { name: "Josh Daicos", games: flat(90, 0.9), owned: 34.5 }),
    player("crow", ["RUC"], 80, { team: "Adelaide", name: "Max Hall" })]);
  const [dog, crow] = view(b, { dog: "RUC", crow: "RUC" }).lines[2].field[0];
  expect(dog).toMatchObject({ name: "Josh Daicos", short: "J. Daicos", price: 500_000, avg: 90, gain: 10_000,
    next: "v WBD", bye: null, close: false, clear: false, locked: false, edited: false, notNamed: false });
  expect(dog!.games).toHaveLength(6);
  expect(dog).toMatchObject({ score: 90, chance: 0.9, owned: 34.5 });      // what he scores if he plays
  expect(crow!.owned).toBeNull();
  expect(crow).toMatchObject({ short: "M. Hall", next: "@ PTA" });
});

test("a bye in the first round left, and one later", () => {
  const off = (r: number): Games => flat(90).map((g, i) => (ROUNDS[i] === r ? null : g));
  const b = board([player("now", ["RUC"], 90, { games: off(1) }),
    player("later", ["RUC"], 80, { team: "Adelaide", games: off(8) })], {
    fixtures: { Geelong: fixture("Footscray", true).map((f, i) => (i === 0 ? null : f)),
      Adelaide: fixture("Port Adelaide", false).map((f, i) => (i === 7 ? null : f)) },
  });
  const { lines } = view(b, { now: "RUC", later: "RUC" });
  const box = (id: string) => lines[2].field[0].find((x) => x?.id === id);
  expect(box("now")).toMatchObject({ next: "Bye", bye: 1, mark: null, notNamed: false });
  expect(box("now")).toMatchObject({ score: null, chance: null });
  expect(box("now")!.games.slice(0, 2)).toEqual([null, { chance: 1, score: 90 }]);
  expect(box("later")).toMatchObject({ next: "@ PTA", bye: 8, mark: "C" });
});

test("captain and vice-captain of the first round left", () => {
  const games: Games = flat(100).map((g, i) => (i === 0 ? [1, 40] : g));
  const b = board([player("later", ["MID"], 100, { games }), player("one", ["MID"], 80), player("two", ["MID"], 70)]);
  const marks = view(b, { later: "MID", one: "MID", two: "MID" }).lines[1].field.flat()
    .flatMap((x) => (x ? [[x.id, x.mark]] : []));
  expect(marks).toEqual([["later", null], ["one", "C"], ["two", "VC"]]);
});

const first = (now: Games[number], later: number): Games => flat(later).map((g, i) => (i === 0 ? now : g));

test("on field is the side for the first round left; each part is drawn best over six rounds first", () => {
  const b = board([player("now", ["RUC"], 0, { games: first([1, 120], 40) }), player("steady", ["RUC"], 90),
    player("bye", ["RUC"], 0, { games: first(null, 110) })]);
  const [, , rucks] = view(b, { now: "RUC", steady: "RUC", bye: "RUC" }).lines;
  expect(ids(rucks.field[0])).toEqual(["steady", "now"]);
  expect(rucks.field[0][1]!.mark).toBe("C");                        // fewest points over six rounds
  expect(ids(rucks.bench)).toEqual(["bye"]);
});

test("equal this round: the better over six rounds is on field", () => {
  const b = board([player("cap", ["MID"], 120), player("vice", ["MID"], 110),
    ...["a", "b", "c"].map((id, i) => player(id, ["RUC"], 0, { games: first([1, 80], 50 + 10 * i) }))]);
  expect(ids(view(b, { cap: "MID", vice: "MID", a: "RUC", b: "RUC", c: "RUC" }).lines[2].field[0])).toEqual(["c", "b"]);
});

test("a doubtful captain is on field: his expected points are lower, but he is in the side if he plays", () => {
  const b = board([player("doubt", ["RUC"], 0, { games: first([0.5, 120], 50) }), player("one", ["RUC"], 90),
    player("two", ["RUC"], 85)]);
  const [, , rucks] = view(b, { doubt: "RUC", one: "RUC", two: "RUC" }).lines;
  expect(rucks.field[0].map((x) => [x!.id, x!.mark])).toEqual([["one", "VC"], ["doubt", "C"]]);
  expect(ids(rucks.bench)).toEqual(["two"]);
});

test("no rounds left: no next game, no captain", () => {
  const b = board([player("a", ["MID"], 80, { games: [] })], { rounds: [], fixtures: { Geelong: [] } });
  expect(view(b, { a: "MID" }).lines[1].field[0][0]).toMatchObject({ next: null, bye: null, games: [], mark: null });
});

test("the visitor's average and chance: shown, marked, and in the price change and order", () => {
  const b = board([player("a", ["RUC"], 60), player("b", ["RUC"], 80), player("c", ["RUC"], 70)]);
  const slots: Squad["slots"] = { a: "RUC", b: "RUC", c: "RUC" };
  const edited = view(b, slots, { edits: { a: { average: 100 }, c: { chance: 0.5 } } });
  const [a] = edited.lines[2].field[0];
  expect(a).toMatchObject({ id: "a", avg: 100, edited: true });
  expect(a!.gain!).toBeGreaterThan(10_000);
  expect(edited.lines[2].bench[0]).toMatchObject({ id: "c", avg: 70, edited: true });
  expect(edited.lines[2].field[0][1]).toMatchObject({ id: "b", edited: false, gain: 10_000 });
});

test("price changes from the round on show, moved by the visitor's numbers; nothing past the rounds we project", () => {
  const gains = [2_000, 4_000, 6_000, 8_000, 10_000, 12_000];
  const b = board([player("a", ["RUC"], 80, { gains, last_change: -3_000 }), player("b", ["RUC"], 70, { gains })]);
  const at = (i: number, edits: SquadState["edits"] = {}) =>
    view(b, { a: "RUC", b: "RUC" }, { edits }, null, i).lines[2].field[0].map((x) => x!);
  expect(at(0)[0]).toMatchObject({ id: "a", changes: gains, lastChange: -3_000 });
  expect(at(0)[1].lastChange).toBeNull();
  expect(at(4)[0].changes).toEqual([10_000, 12_000]);
  expect(at(6)[0].changes).toEqual([]);
  const mine = at(0, { a: { average: 110 } });
  expect(mine[0].changes).toHaveLength(6);
  mine[0].changes.forEach((c, i) => expect(c!).toBeGreaterThan(gains[i]));
  expect(mine[1].changes).toEqual(gains);
});

test("price figures off: no price change, even for an edited player", () => {
  const b = board([player("a", ["MID"], 80, { gain: null }), player("b", ["MID"], 70, { gain: null })],
    { ahead: null, magic: null, magic_ahead: [] });
  const { lines } = view(b, { a: "MID", b: "MID" }, { edits: { a: { average: 100 } } });
  expect(lines[1].field[0].slice(0, 2)).toMatchObject([{ id: "a", avg: 100, gain: null }, { id: "b", gain: null }]);
});

test("a player we don't project has no price change until the visitor gives him an average and a chance", () => {
  const b = board([player("a", ["MID"], 0, { avg: null, gain: null, games: flat(0, 0) })]);
  const box = (state: Partial<SquadState>) => view(b, { a: "MID" }, state).lines[1].field[0][0]!;
  expect(box({})).toMatchObject({ avg: null, gain: null });
  expect(box({ edits: { a: { average: 90 } } })).toMatchObject({ avg: 90, gain: null });
  expect(box({ edits: { a: { chance: 1 } } })).toMatchObject({ avg: null, gain: null });
  expect(box({ edits: { a: { average: 90, chance: 1 } } }).gain).toBeGreaterThan(0);
});

test("close: someone could come in for less than 5 points a round", () => {
  const b = board(["a", "b", "c", "d"].map((id) => player(id, ["MID"], 80)));
  const slots: Squad["slots"] = { a: "MID", b: "MID", c: "MID", d: "MID" };
  const close = (swaps: Record<string, Best | null> | null) =>
    view(b, slots, {}, swaps).lines[1].field[0].map((x) => x!.close);
  expect(close({ a: best(-4.9), b: best(-5), c: null, d: best(1) })).toEqual([true, false, false, true]);
  expect(close(null)).toEqual([false, false, false, false]);
});

test("locks show on our squad only", () => {
  const b = board([player("a", ["MID"], 80)]);
  const locked = (state: Partial<SquadState>) =>
    view(b, { a: "MID" }, { locked: ["a"], ...state }).lines[1].field[0][0]!.locked;
  expect(locked({})).toBe(true);
  expect(locked({ mine: { slots: { a: "MID" } } })).toBe(false);
});

test("not on his club's sheet: flagged even when the visitor says he plays", () => {
  const out: Games = flat(80).map((g, i) => (i === 0 ? [0, 80] : g));
  const b = board([player("out", ["MID"], 80, { games: out }), player("named", ["MID"], 70),
    player("nosheet", ["MID"], 60, { team: "Adelaide", games: out })], { sheets: ["Geelong"] });
  const slots: Squad["slots"] = { out: "MID", named: "MID", nosheet: "MID" };
  const flags = (state: Partial<SquadState>) => Object.fromEntries(view(b, slots, state)
    .lines[1].field.flat().flatMap((x) => (x ? [[x.id, x.notNamed]] : [])));
  expect(flags({})).toEqual({ out: true, named: false, nosheet: false });
  expect(flags({ edits: { out: { chance: 1 } } }).out).toBe(true);
});

test("a player no longer priced is named and leaves his place empty", () => {
  const b = board([player("a", ["RUC"], 80)]);
  const { lines, gone } = view(b, { a: "RUC", old: "RUC", older: "UTIL" }, { names: { a: "Sam a", old: "Old Name" } });
  expect(gone).toEqual(["Old Name", "A player"]);
  expect(ids(lines[2].field[0])).toEqual(["a", null]);
});

test("the CSV: one row a player, field, interchange, utility; unknown figures empty", () => {
  const b = board([player("a", ["DEF", "MID"], 90.25, { team: "Footscray", gain: -12_345, owned: 12.5 }), player("r1", ["RUC"], 80),
    player("r2", ["RUC"], 70), player("r3", ["RUC"], 60, { avg: null, gain: null }), player("u", ["FWD"], 50)]);
  const csv = parseCsv(squadCsv(view(b, { u: "UTIL", r1: "RUC", r2: "RUC", r3: "RUC", a: "DEF" }), 3));
  expect(csv).toEqual([
    ["player", "team", "positions", "place", "price", "avg", "gain", "captain_r3", "score_r3", "chance_r3",
      "owned"],
    ["Sam a", "Western Bulldogs", "DEF/MID", "DEF", "500000", (90.25).toFixed(1), "-12345", "C", "90", "100", "12.5"],
    ["Sam r1", "Geelong Cats", "RUC", "RUC", "500000", "80.0", "10000", "VC", "80", "100", ""],
    ["Sam r2", "Geelong Cats", "RUC", "RUC", "500000", "70.0", "10000", "", "70", "100", ""],
    ["Sam r3", "Geelong Cats", "RUC", "RUC interchange", "500000", "", "", "", "60", "100", ""],
    ["Sam u", "Geelong Cats", "FWD", "Utility", "500000", "50.0", "10000", "", "50", "100", ""],
  ]);
});

test("a later round on show: its opponent, score, captain and side, in the same order", () => {
  const games = (later: number): Games => flat(70).map((g, i) => (i === 2 ? [0.8, later] : g));
  const b = board([player("a", ["RUC"], 70, { games: games(40) }), player("b", ["RUC"], 70, { games: games(90) }),
    player("c", ["RUC"], 70, { games: games(60) })], {
    fixtures: { Geelong: fixture("Footscray", true).map((f, i) => (i === 2 ? { opponent: "Adelaide", home: false } : f)) },
  });
  const slots: Squad["slots"] = { a: "RUC", b: "RUC", c: "RUC" };
  const now = view(b, slots).lines[2];
  expect([ids(now.field[0]), ids(now.bench)]).toEqual([["b", "a"], ["c"]]);
  const later = view(b, slots, {}, null, 2).lines[2];
  expect([ids(later.field[0]), ids(later.bench)]).toEqual([["b", "c"], ["a"]]);
  expect(later.field[0][0]).toMatchObject({ next: "@ ADE", score: 90, chance: 0.8, mark: "C" });
  expect(later.field[0][0]!.games).toHaveLength(6);
  expect(view(b, slots, {}, null, 7).lines[2].field[0][0]!.games).toHaveLength(1);
});

test("the visitor's captain is marked and on field in his round only", () => {
  const b = board([player("a", ["RUC"], 90), player("b", ["RUC"], 80), player("c", ["RUC"], 50)]);
  const slots: Squad["slots"] = { a: "RUC", b: "RUC", c: "RUC" };
  const marks = (at: number) => {
    const line = view(b, slots, { captains: { 2: { captain: "c" } } }, null, at).lines[2];
    return [...line.field[0], ...line.bench].map((x) => [x!.id, x!.mark]);
  };
  expect(marks(0)).toEqual([["a", "C"], ["b", "VC"], ["c", null]]);
  expect(marks(1)).toEqual([["a", "VC"], ["c", "C"], ["b", null]]);
});

const AT = "2027-05-06T17:30:00+08:00";
const starts = (first: string | undefined) => fixture("Footscray", true).map((f, i) => (i ? f : { ...f, start: first }));
const runs = (b: ClassicSquadBoard, slots: Squad["slots"], edits: SquadState["edits"] = {}) =>
  runners(b, toInputs(b, edits), { slots });

test("who isn't playing in the round, byes first: a bye, or a team sheet without him", () => {
  const left = (first: [number, number] | null): Games => flat(70).map((g, i) => (i ? g : first));
  const b = board([player("in", ["MID"], 70), player("left", ["DEF"], 70, { games: left([0, 70]) }),
    player("doubt", ["RUC"], 70, { games: left([0.3, 70]) }),
    player("bye", ["FWD"], 70, { team: "Adelaide", games: left(null) }),
    player("unnamed", ["DEF"], 70, { team: "Sydney", games: left([0, 70]) })], {
    sheets: ["Geelong"], fixtures: { Geelong: starts(AT), Sydney: starts(AT),
      Adelaide: starts(AT).map((f, i) => (i ? f : null)) },
  });
  const slots: Squad["slots"] = { in: "MID", left: "DEF", doubt: "RUC", bye: "FWD", unnamed: "UTIL" };
  const start = Date.parse(AT);
  expect(runs(b, slots)).toEqual([
    { id: "bye", slot: "FWD", positions: ["FWD"], chance: 0, score: 0, start: null, out: true },
    { id: "in", slot: "MID", positions: ["MID"], chance: 1, score: 70, start, out: false },
    { id: "left", slot: "DEF", positions: ["DEF"], chance: 0, score: 70, start, out: true },
    { id: "doubt", slot: "RUC", positions: ["RUC"], chance: 0.3, score: 70, start, out: false },
    { id: "unnamed", slot: "UTIL", positions: ["DEF"], chance: 0, score: 70, start, out: false },
  ]);
  // The visitor knows better, or only thinks so: neither is certain.
  const out = (edits: SquadState["edits"]) => runs(b, slots, edits).filter((m) => m.out).map((m) => m.id);
  expect(out({ left: { chance: 0.5 }, in: { chance: 0 } })).toEqual(["bye"]);
});

test("a round the loophole could work in: a sheet out or a bye, and every start known", () => {
  const sydney = { Sydney: starts(AT) };
  const may = (over: Partial<ClassicSquadBoard>) => loopholeRound(board([], { fixtures: sydney, ...over }));
  expect(may({})).toBe(false);
  expect(may({ sheets: ["Sydney"] })).toBe(true);
  expect(may({ fixtures: { ...sydney, Geelong: [null] } })).toBe(true);
  expect(may({ fixtures: { Sydney: starts(undefined), Geelong: [null] } })).toBe(false);          // an older API
  expect(may({ fixtures: { ...sydney, Geelong: [null] }, rounds: [] })).toBe(false);
});
