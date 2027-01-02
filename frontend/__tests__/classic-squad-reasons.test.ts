import { expect, test } from "vitest";

import type { ClassicSquadBoard, ClassicSquadPlayer } from "@/lib/api";
import { toInputs } from "@/lib/classic-squad/inputs";
import { whyIn, whyOut } from "@/lib/classic-squad/reasons";
import type { Slot } from "@/lib/classic-squad/types";

type Games = ClassicSquadPlayer["games"];
const game = (score: number, chance = 1): [number, number] => [chance, score];
const games = (score: number, n = 6): Games => Array.from({ length: n }, () => game(score));

const man = (id: string, over: Partial<ClassicSquadPlayer> = {}): ClassicSquadPlayer => ({
  player_id: id, name: id, team: id === "out" ? "Carlton" : "Geelong", positions: ["MID"], price: 500_000, avg: 80,
  recent: [], breakeven: null, gain: 0, games: games(80), ...over,
});

const board = (players: ClassicSquadPlayer[], over: Partial<ClassicSquadBoard> = {}): ClassicSquadBoard => ({
  season: 2027, round: 2, as_at: "2027-03-30", old: false,
  rules: { cap: 18_400_000, squad: {}, field: {}, bye_rounds: [], bye_best: 18 },
  rounds: [3, 4, 5, 6, 7, 8], ahead: 8, magic: 10_000, magic_ahead: [], sheets: [], fixtures: {}, players, ...over,
});

const SLOTS: Record<string, Slot> = { out: "MID", mate: "MID" };
/** "out" against a weaker team-mate, so the lowest-on-the-line words stay out unless a test wants them. */
const why = (out: Partial<ClassicSquadPlayer>, over: Partial<ClassicSquadBoard> = {}, slots = SLOTS, mate = 70) => {
  const b = board([man("out", out), man("mate", { games: games(mate) })], over);
  return whyOut(b, toInputs(b), slots, "out");
};
const first = (g: Games[number]): Games => [g, ...games(80, 5)];

test("out: left off a team sheet", () => {
  expect(why({ games: first(game(80, 0)) }, { sheets: ["Carlton"] })).toBe("Not named for Round 3");
});

test("out: unlikely to play, and no sheet yet", () => {
  expect(why({ games: first(game(80, 0.4)) })).toBe("40% to play Round 3");
  expect(why({ games: first(game(80, 0)) }, { sheets: ["Geelong"] })).toBe("0% to play Round 3");
});

test("out: a bye in the next two rounds, not the third", () => {
  expect(why({ games: [game(80), null, ...games(80, 4)] })).toBe("Bye in Round 4");
  expect(why({ games: [null, ...games(80, 5)] })).toBe("Bye in Round 3");
  expect(why({ games: [game(80), game(80), null, ...games(80, 3)] })).toBe("Projected 80");
});

test("out: a price about to fall", () => {
  expect(why({ breakeven: 95 })).toBe("Price about to fall: breakeven 95, projected 80");
  expect(why({ breakeven: 94 })).toBe("Projected 80");
  expect(why({ breakeven: 95 }, { ahead: null })).toBe("Projected 80");
  // Named, but we have no projection: nothing to hold the breakeven against.
  expect(why({ breakeven: 40, games: first(game(0)) })).toBe("Projected 80");
});

test("out: the lowest on his line, but not as utility, on a tie or alone", () => {
  expect(why({}, {}, SLOTS, 90)).toBe("Projected 80, lowest on your MID line");
  expect(why({}, {}, { out: "UTIL", mate: "MID" }, 90)).toBe("Projected 80");
  expect(why({}, {}, SLOTS, 80)).toBe("Projected 80");
  expect(why({}, {}, { out: "MID" }, 90)).toBe("Projected 80");
});

test("out: the first that applies wins", () => {
  expect(why({ games: [game(80, 0), null, ...games(80, 4)], breakeven: 120 }, { sheets: ["Carlton"] }, SLOTS, 90))
    .toBe("Not named for Round 3");
  expect(why({ games: [game(80), null, ...games(80, 4)], breakeven: 120 }, {}, SLOTS, 90)).toBe("Bye in Round 4");
});

test("out: no games left says a number, and so does the end of a season", () => {
  expect(why({ games: [null] }, { rounds: [24], ahead: null }, SLOTS, 0)).toBe("Bye in Round 24");
  expect(why({ games: [game(0, 0.9)] }, { rounds: [24] }, SLOTS, 0)).toBe("Projected 0");
  expect(why({ games: [] }, { rounds: [], ahead: null }, SLOTS, 0)).toBe("Projected 0");
});

const inn = (p: Partial<ClassicSquadPlayer>, out: Partial<ClassicSquadPlayer> = {},
             over: Partial<ClassicSquadBoard> = {}) => {
  const b = board([man("out", out), man("in", p)], over);
  return whyIn(b, toInputs(b), "in", "out");
};
const BYES = { rules: { cap: 18_400_000, squad: {}, field: {}, bye_rounds: [4, 6], bye_best: 18 } };
const OFF: Games = [game(80), null, ...games(80, 4)];

test("in: clearly better", () => {
  expect(inn({ games: games(85) })).toBe("Projected 85.0, +5 a game");
  expect(inn({ games: games(84) })).toBe("Projected 84.0");
});

test("in: a price rising", () => {
  expect(inn({ gain: 30_000 })).toBe("Price rising: +$30k by Round 8");
  expect(inn({ gain: 29_000 })).toBe("Projected 80.0");
  expect(inn({ gain: 30_000 }, {}, { ahead: null })).toBe("Projected 80.0");
});

test("in: plays the byes he misses", () => {
  expect(inn({}, { games: OFF }, BYES)).toBe("No bye up to Round 6");
  expect(inn({ games: OFF }, { games: OFF }, BYES)).toBe("Projected 80.0");
  expect(inn({}, {}, BYES)).toBe("Projected 80.0");
});

test("in: cheaper", () => {
  expect(inn({ price: 380_000 })).toBe("Projected 80.0, frees $120k");
  expect(inn({ price: 480_000 })).toBe("Projected 80.0");
});

test("in: the first that applies wins", () => {
  const all = { gain: 50_000, price: 300_000 };
  expect(inn({ ...all, games: games(90) }, { games: OFF }, BYES)).toBe("Projected 90.0, +10 a game");
  expect(inn(all, { games: OFF }, BYES)).toBe("Price rising: +$50k by Round 8");
  expect(inn({ price: 300_000 }, { games: OFF }, BYES)).toBe("No bye up to Round 6");
});

test("in: no games left on either side gives no NaN or minus zero", () => {
  expect(inn({ games: [] }, { games: [] }, { rounds: [], ahead: null })).toBe("Projected 0.0");
});
