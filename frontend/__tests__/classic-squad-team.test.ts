import { expect, test } from "vitest";

import type { ClassicSquadPlayer } from "@/lib/api";
import {
  type Action, dropUnknown, emptyState, type Priced, reduce, type SquadState, start,
} from "@/lib/classic-squad/state";
import { rebank, rollOver, spendable, traded, tradesLeft } from "@/lib/classic-squad/team";
import type { Squad } from "@/lib/classic-squad/types";

const player = (id: string, positions: string[], price = 500_000): ClassicSquadPlayer => ({
  player_id: id, name: `Name ${id}`, team: "Geelong", positions, price, avg: 80, recent: [], gain: 0, games: [],
});
const board = (rounds = [5, 6], prices: Record<string, number> = {}): Priced => ({
  rounds, rules: { cap: 3_000_000, squad: { DEF: 2, MID: 1, RUC: 1, FWD: 1 } },
  players: [player("d1", ["DEF"]), player("d2", ["DEF"]), player("dm", ["DEF", "MID"]), player("m1", ["MID"]),
    player("m2", ["MID"]), player("r1", ["RUC"]), player("f1", ["FWD"]), player("u1", ["FWD"]), player("dear", ["MID"])]
    .map((p) => ({ ...p, price: prices[p.player_id] ?? p.price })),
});
const SQUAD: Squad["slots"] = { d1: "DEF", d2: "DEF", m1: "MID", r1: "RUC", f1: "FWD", u1: "UTIL" };
const swapped = (from: Squad["slots"], out: string, to: string) =>
  Object.fromEntries(Object.entries(from).map(([id, s]) => [id === out ? to : id, s]));
const run = (from: SquadState, b: Priced, ...actions: Action[]) =>
  actions.reduce((h, a) => reduce(h, a, h.now.mine, b), start(from)).now;
const team = run({ ...emptyState, mine: { slots: SQUAD } }, board(), { type: "setTeam", bank: 100_000 });

test("trades are the players in now who weren't in the team, so trading back gives the trade back", () => {
  const one = run(team, board(), { type: "swap", slots: swapped(SQUAD, "m1", "m2") });
  expect(traded(one.team!, one.mine!.slots)).toEqual(["m2"]);
  expect(tradesLeft(one, 2)).toBe(1);
  const back = run(one, board(), { type: "swap", slots: SQUAD });
  expect([tradesLeft(back, 2), back.bank]).toEqual([2, 100_000]);
});

test("moving players between their positions isn't a trade", () => {
  const full: SquadState = { ...emptyState, mine: { slots: swapped(SQUAD, "d2", "dm") } };
  const before = run(full, board(), { type: "setTeam", bank: 0 });
  const moved = { ...before.mine!.slots, dm: "MID", m1: "UTIL", u1: "FWD", f1: "FWD" } as Squad["slots"];
  expect(traded(before.team!, moved)).toEqual([]);
});

test("the bank pays and is paid; what can be spent stays the same until prices move", () => {
  const b = board([5, 6], { m2: 550_000 });
  const one = run(team, b, { type: "swap", slots: swapped(SQUAD, "m1", "m2") });
  expect(one.bank).toBe(50_000);
  expect(spendable(one, b)).toBe(spendable(team, b));
  const gone = run(team, b, { type: "remove", id: "m1" });
  expect(gone.bank).toBe(600_000);
});

test("a player who costs more than the bank can't be added, and the starting cap no longer counts", () => {
  const b = board([5, 6], { dear: 700_000, d1: 900_000 });      // the 30 are worth more than the cap
  const gone = run(team, b, { type: "remove", id: "m1" });
  expect(run(gone, b, { type: "add", id: "dear", slot: "MID" })).toBe(gone);
  expect(run(gone, b, { type: "add", id: "m2", slot: "MID" }).mine!.slots.m2).toBe("MID");
});

test("while the visitor fills in his team no price stops him", () => {
  const b = board([5, 6], { dear: 2_900_000 });
  const filling: SquadState = { ...emptyState, mine: { slots: { d1: "DEF" } } };
  expect(run(filling, b, { type: "add", id: "dear", slot: "MID" }).mine!.slots.dear).toBe("MID");
  expect(run(filling, board([1, 2], { dear: 2_900_000 }), { type: "add", id: "dear", slot: "MID" })).toBe(filling);
});

test("a team needs a full squad, a round after the first and a real bank", () => {
  const part: SquadState = { ...emptyState, mine: { slots: { d1: "DEF" } } };
  expect(run(part, board(), { type: "setTeam", bank: 0 })).toBe(part);
  const full: SquadState = { ...emptyState, mine: { slots: SQUAD } };
  expect(run(full, board([1, 2]), { type: "setTeam", bank: 0 })).toBe(full);
  expect(run(full, board(), { type: "setTeam", bank: -1 })).toBe(full);
});

test("a new round: the squad and its bank become the team, at the new prices", () => {
  const one = run(team, board(), { type: "swap", slots: swapped(SQUAD, "m1", "m2") }, { type: "tradesLeft", left: 3 });
  const next = rollOver(one, board([6], { m2: 600_000 }));
  expect(next.team).toEqual({ round: 6, slots: one.mine!.slots, bank: 100_000 });
  expect([next.bank, tradesLeft(next, 2)]).toEqual([100_000, 2]);
  expect(spendable(next, board([6], { m2: 600_000 }))).toBe(3_200_000);
  expect(rollOver(next, board([6]))).toBe(next);
});

test("a trade left half made when the round started is dropped", () => {
  const half = run(team, board(), { type: "remove", id: "m1" });
  const next = rollOver(half, board([6]));
  expect([next.mine!.slots, next.bank]).toEqual([SQUAD, 100_000]);
});

test("trades left can be put right by hand, counting those already made", () => {
  const one = run(team, board(), { type: "swap", slots: swapped(SQUAD, "m1", "m2") }, { type: "tradesLeft", left: 0 });
  expect([tradesLeft(one, 2), one.team!.allowed]).toEqual([0, 1]);
});

test("looking at our squad keeps the team; changing ours by hand gives it up", () => {
  const away = run(team, board(), { type: "useOurs" });
  expect([away.mine, away.aside]).toEqual([null, { slots: SQUAD }]);
  expect(run(away, board(), { type: "myTeam" })).toEqual(team);
  const ours: Squad = { slots: { d1: "DEF" } };
  const taken = reduce(start(away), { type: "takeOurs" }, ours, board()).now;
  expect([taken.mine, taken.team, taken.aside, taken.bank]).toEqual([ours, null, null, 0]);
});

test("on a team, a lock holds him and ruling out is for others; our own locks are left alone", () => {
  const with_ = { ...team, locked: ["r1"] };
  const held = run(with_, board(), { type: "lock", id: "m1" },
    { type: "ruleOut", id: "m2" }, { type: "ruleOut", id: "d1" });
  expect([held.hold, held.avoid, held.locked, held.out]).toEqual([["m1"], ["m2"], ["r1"], []]);
  expect(run(held, board(), { type: "unlock", id: "m1" }, { type: "allow", id: "m2" })).toEqual(with_);
});

test("money overspent by hand can't be carried into a round: the bank starts again from nothing", () => {
  const b = board([5, 6], { dear: 900_000 });
  const over = run(team, b, { type: "swap", slots: swapped(SQUAD, "m1", "dear") });
  expect(over.bank).toBe(-300_000);
  const next = rollOver(over, board([6]));
  expect([next.team!.bank, next.bank]).toEqual([0, 0]);
});

const without = (b: Priced, id: string): Priced => ({ ...b, players: b.players.filter((p) => p.player_id !== id) });
/** As the page opens a saved state. */
const opened = (s: SquadState, b: Priced) => {
  const { state, gone } = dropUnknown(rollOver(s, b), b.players);
  return { state: rebank(state, b), gone };
};

test("prices that move within the round: trading back leaves the bank as it was", () => {
  const one = run(team, board(), { type: "swap", slots: swapped(SQUAD, "m1", "m2") });
  const b = board([5, 6], { m1: 600_000 });
  const back = run(one, b, { type: "swap", slots: SQUAD });
  expect([tradesLeft(back, 2), back.bank]).toEqual([2, 100_000]);
});

test("the bank is put right on opening after prices move, for a team kept aside too", () => {
  const one = run(team, board(), { type: "swap", slots: swapped(SQUAD, "m1", "m2") });
  const b = board([5, 6], { m1: 600_000 });
  const { state } = opened(one, b);
  expect(state.bank).toBe(200_000);
  expect(spendable(state, b)).toBe(spendable(run(state, b, { type: "swap", slots: SQUAD }), b));
  expect(opened(run(one, board(), { type: "useOurs" }), b).state.bank).toBe(200_000);
  expect(rebank(state, b)).toBe(state);
});

test("a player sold who has no price now: the bank is kept, then moves with each change", () => {
  const one = run(team, board(), { type: "swap", slots: swapped(SQUAD, "m1", "m2") });
  const b = without(board([5, 6], { dear: 550_000 }), "m1");
  const { state, gone } = opened(one, b);
  expect([gone, state.bank, tradesLeft(state, 2)]).toEqual([[], 100_000, 1]);
  const two = run(state, b, { type: "swap", slots: swapped(SQUAD, "m1", "dear") });
  expect([two.bank, spendable(two, b)]).toEqual([50_000, spendable(state, b)]);
});

test("a new round after a finished trade keeps it, whoever of the two has lost his price", () => {
  const one = run(team, board(), { type: "swap", slots: swapped(SQUAD, "m1", "m2") });
  const sold = opened(one, without(board([6]), "m1"));
  expect([sold.gone, sold.state.mine, sold.state.team!.slots]).toEqual([[], one.mine, one.mine!.slots]);
  const bought = opened(one, without(board([6]), "m2"));
  const rest = Object.fromEntries(Object.entries(one.mine!.slots).filter(([id]) => id !== "m2"));
  expect([bought.gone, bought.state.mine!.slots, bought.state.bank]).toEqual([["Name m2"], rest, 100_000]);
  expect(traded(bought.state.team!, { ...rest, m1: "MID" })).toEqual(["m1"]);
});

test("a half-made trade is dropped in a new round even when the player sold has lost his price", () => {
  const half = run(team, board(), { type: "remove", id: "m1" });
  const { state, gone } = opened(half, without(board([6]), "m1"));
  const rest = Object.fromEntries(Object.entries(SQUAD).filter(([id]) => id !== "m1"));
  expect([state.team!.slots, state.mine!.slots, state.bank, gone]).toEqual([SQUAD, rest, 100_000, ["Name m1"]]);
  expect(opened(state, without(board([7]), "m1")).gone).toEqual(["Name m1"]);     // still named a round later
});

test("a team kept aside moves to the new round too, and names who is no longer priced", () => {
  const away = run(team, board(), { type: "lock", id: "m1" }, { type: "useOurs" });
  const { state, gone } = opened({ ...away, avoid: ["old"], names: { m1: "Name m1" } }, without(board([6]), "m1"));
  const rest = Object.fromEntries(Object.entries(SQUAD).filter(([id]) => id !== "m1"));
  expect(gone).toEqual(["Name m1"]);
  expect(state).toMatchObject({ mine: null, aside: { slots: rest }, team: { round: 6, slots: SQUAD } });
  expect([state.hold, state.avoid]).toEqual([[], []]);
});

test("a held player traded out by hand isn't held any more, nor one traded in kept out", () => {
  const held = run(team, board(), { type: "lock", id: "m1" }, { type: "lock", id: "d1" },
    { type: "ruleOut", id: "m2" });
  const one = run(held, board(), { type: "swap", slots: swapped(SQUAD, "m1", "m2") });
  expect([one.hold, one.avoid]).toEqual([["d1"], []]);
});

test("filling in the team again keeps its bank to start from; holds go", () => {
  const held = run(team, board(), { type: "lock", id: "m1" }, { type: "editTeam" });
  expect(held).toEqual({ ...team, team: null });
  expect(run(held, board(), { type: "remove", id: "m1" }).bank).toBe(100_000);
});

test("both captains at once: two different players of the squad", () => {
  const both = (captain: string, vice: string): Action => ({ type: "captains", round: 5, captain, vice });
  const one = run(team, board(), both("m1", "r1"));
  expect(one.captains).toEqual({ 5: { captain: "m1", vice: "r1" } });
  for (const bad of [both("m1", "r1"), both("m1", "m1"), both("m1", "m2")]) expect(run(one, board(), bad)).toBe(one);
});

test("start again isn't spent while a team is kept aside", () => {
  expect(run(team, board(), { type: "useOurs" }, { type: "startAgain" })).toEqual(emptyState);
});
