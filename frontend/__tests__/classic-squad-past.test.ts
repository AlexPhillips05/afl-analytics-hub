import { beforeEach, expect, test } from "vitest";

import type { ClassicSquadBoard, ClassicSquadPlayer } from "@/lib/api";
import { emergencies } from "@/lib/classic-squad/emergencies";
import { keep, keptKey, readKept } from "@/lib/classic-squad/kept";
import { pastRounds, sideOf } from "@/lib/classic-squad/past";
import type { Line, Slot, Squad } from "@/lib/classic-squad/types";

const RULES: ClassicSquadBoard["rules"] = {
  cap: 18_400_000, squad: { DEF: 3, MID: 1, RUC: 1, FWD: 1 }, field: { DEF: 2, MID: 1, RUC: 1, FWD: 1 },
  bye_rounds: [], bye_best: 3,
};
const man = (id: string, slot: Slot, guess: number | null, real: number | null, positions?: Line[]) =>
  ({ id, slot, guess, real, positions: positions ?? [slot as Line], ground: real === null ? null : 80 });
const MEN = [
  man("d1", "DEF", 90, null), man("d2", "DEF", 80, 70), man("d3", "DEF", 60, 40), man("m1", "MID", 100, 120),
  man("r1", "RUC", 95, null), man("f1", "FWD", 75, 88), man("u1", "UTIL", 50, 30, ["RUC", "FWD"]),
];

test("the side is picked on our projection from those who played, with cover from the bench and the utility", () => {
  const real = sideOf(RULES, false, MEN, "real", { captain: "m1", vice: "f1" });
  expect([...real.on.keys()].sort()).toEqual(["d2", "d3", "f1", "m1", "u1"]);
  expect(real.points).toBe(70 + 40 + 120 + 30 + 88 + 120);
  const guess = sideOf(RULES, false, MEN, "guess", { captain: "m1", vice: "f1" });
  expect(guess.points).toBe(90 + 80 + 100 + 95 + 75 + 100);
});

test("a better score left on the bench doesn't count", () => {
  const men = [man("d1", "DEF", 90, 50), man("d2", "DEF", 80, 50), man("d3", "DEF", 60, 130)];
  expect(sideOf(RULES, false, men, "real", {}).points).toBe(100);
});

test("the vice-captain counts twice when the captain misses; neither, and nobody does", () => {
  const points = (captain: string, vice: string) => sideOf(RULES, false, MEN, "real", { captain, vice }).points;
  expect(points("d1", "f1") - points("d1", "r1")).toBe(88);
  expect(points("d1", "r1")).toBe(348);
});

const SHORT = [
  { ...man("d1", "DEF", 90, 12), ground: 20 }, man("d2", "DEF", 80, 70), man("d3", "DEF", 60, 40),
  man("m1", "MID", 100, 120), man("f1", "FWD", 75, 88), man("u1", "UTIL", 50, 65, ["DEF", "FWD"]),
];

test("under half the game, the line's emergency comes on if he scored more, and it is his score that counts", () => {
  const side = sideOf(RULES, false, SHORT, "real", {});
  expect([...side.off]).toEqual(["d1"]);
  expect([...side.on.keys()].sort()).toEqual(["d2", "d3", "f1", "m1"]);
  expect(side.points).toBe(70 + 40 + 120 + 88);
  expect(sideOf(RULES, false, SHORT, "real", {}, { DEF: "u1" }).points).toBe(70 + 65 + 120 + 88);      // the one chosen
  const enough = SHORT.map((m) => (m.id === "d1" ? { ...m, ground: 50 } : m));
  expect(sideOf(RULES, false, enough, "real", {}).points).toBe(12 + 70 + 120 + 88);
  const better = SHORT.map((m) => (m.id === "d1" ? { ...m, real: 41 } : m));
  expect(sideOf(RULES, false, better, "real", {}).off.size).toBe(0);
  expect(sideOf(RULES, false, SHORT, "guess", {}).points).toBe(90 + 80 + 100 + 75);
});

test("a captain under half the game gives the double to a vice-captain who scored more; the emergency never gets it", () => {
  const twice = (captain: string, vice: string) =>
    sideOf(RULES, false, SHORT, "real", { captain, vice }).points - sideOf(RULES, false, SHORT, "real", {}).points;
  expect(twice("d1", "f1")).toBe(88);
  expect(twice("d1", "r9")).toBe(12);
  expect(twice("m1", "f1")).toBe(120);
});

test("each line has one emergency, and the utility only one line", () => {
  const spare = [man("u", "UTIL", 70, 0, ["DEF", "MID"]), man("d", "DEF", 60, 0), man("m", "MID", 50, 0)];
  expect(emergencies(spare)).toEqual({ DEF: "u", MID: "m" });
  expect(emergencies(spare, { MID: "u" })).toEqual({ DEF: "d", MID: "u" });
  expect(emergencies(spare, { DEF: "gone" })).toEqual({ DEF: "u", MID: "m" });
});

test("in a bye round only the best scores count, and the captain still counts twice", () => {
  expect(sideOf(RULES, true, MEN, "real", { captain: "m1" }).points).toBe(120 + 88 + 70 + 120);
});

const player = (id: string, line: string, past: ClassicSquadPlayer["past"]): ClassicSquadPlayer => ({
  player_id: id, name: `Sam ${id}`, team: "Geelong", positions: [line], price: 600_000, avg: 80, recent: [], gain: null,
  games: [], past,
});
const board = (scored = true): ClassicSquadBoard => ({
  season: 2027, round: 2, as_at: "", old: false, rules: RULES, rounds: [], ahead: null, magic: null, magic_ahead: [],
  sheets: [], fixtures: {},
  past: { rounds: [{ round: 1, bye: false, scored: true }, { round: 2, bye: false, scored }],
    fixtures: { Geelong: [{ opponent: "Footscray", home: true }, null] } },
  players: [
    player("a", "MID", [[500_000, 12_000, 90, 101], [512_000, null, 80, null]]),
    player("b", "MID", [[400_000, -3_000, 70, 60], [397_000, null, 85, null]]),
  ],
});
const shown: Squad = { slots: { a: "MID" } };

test("a round looks back on the squad kept for it, else on the one on show", () => {
  const [one, two] = pastRounds(board(), { 1: { slots: { b: "MID" }, captain: "b" } }, shown, {});
  expect(one).toMatchObject({ round: 1, kept: true, scored: true, points: 120, projected: 140 });
  expect(one.view.lines[1].field[0][0]).toMatchObject({
    id: "b", price: 400_000, changes: [-3_000], score: 60, next: "v WBD", mark: "C", past: { projected: 70, scored: true },
  });
  expect(two).toMatchObject({ round: 2, kept: false, points: 0, projected: 160 });
  expect(two.view.lines[1].field[0][0]).toMatchObject({ id: "a", next: "Bye", score: null });
});

test("scores not in yet: no points, and the projection still shows", () => {
  expect(pastRounds(board(false), {}, shown, {})[1]).toMatchObject({ scored: false, points: null, projected: 160 });
});

test("before Round 1, or from an API that doesn't say, there are no rounds to look back on", () => {
  expect(pastRounds({ ...board(), past: undefined }, {}, shown, {})).toEqual([]);
});

beforeEach(() => localStorage.clear());

test("squads are kept by round, the last one written staying; what can't be read is left out", () => {
  keep(2027, 1, { slots: { a: "MID" } });
  keep(2027, 1, { slots: { b: "MID" }, captain: "b" });
  keep(2027, 2, { slots: { a: "MID" } });
  expect(readKept(2027)).toEqual({ 1: { slots: { b: "MID" }, captain: "b" }, 2: { slots: { a: "MID" } } });
  localStorage.setItem(keptKey(2027), JSON.stringify({ 1: { slots: { a: "WING" } }, 2: { slots: { a: "MID" } }, 3: 4 }));
  expect(Object.keys(readKept(2027))).toEqual(["2"]);
  localStorage.setItem(keptKey(2027), "{");
  expect(readKept(2027)).toEqual({});
});
