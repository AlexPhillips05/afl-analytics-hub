import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { useSquad } from "@/components/classic/use-squad";
import type { ClassicSquadBoard, ClassicSquadPlayer } from "@/lib/api";
import type { Ask } from "@/lib/classic-squad/messages";
import { readKept } from "@/lib/classic-squad/kept";
import { emptyState, type SquadState } from "@/lib/classic-squad/state";
import { squadKey } from "@/lib/classic-squad/storage";
import type { Squad } from "@/lib/classic-squad/types";

const player = (id: string, line: string, price = 500_000): ClassicSquadPlayer => ({
  player_id: id, name: `Sam ${id}`, team: "Geelong", positions: [line], price, avg: 80, recent: [], gain: 0,
  games: [[1, 80], [1, 80]],
});
const board = (rounds: number[], over: Partial<ClassicSquadBoard> = {}): ClassicSquadBoard => ({
  season: 2027, round: rounds[0] - 1, as_at: "2027-03-01T00:00:00Z", old: false,
  rules: { cap: 2_600_000, squad: { DEF: 1, MID: 1, RUC: 1, FWD: 1 }, field: { DEF: 1, MID: 1, RUC: 1, FWD: 1 },
    bye_rounds: [], bye_best: 18 },
  rounds, ahead: rounds[1], magic: 10_000, magic_ahead: [10_000, 10_000], sheets: [],
  fixtures: { Geelong: rounds.map(() => ({ opponent: "Footscray", home: true })) },
  players: [player("d", "DEF"), player("m", "MID"), player("n", "MID"), player("r", "RUC"), player("f", "FWD"),
    player("u", "FWD")],
  ...over,
});
const SQUAD: Squad["slots"] = { d: "DEF", m: "MID", r: "RUC", f: "FWD", u: "UTIL" };
const TRADED: Squad["slots"] = { d: "DEF", n: "MID", r: "RUC", f: "FWD", u: "UTIL" };

let asked: Ask[] = [];
class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(ask: Ask) {
    asked.push(ask);
    setTimeout(() => act(() => this.onmessage?.({ data: ask.kind === "swaps" ? { swaps: {} } : { failed: "load" } })));
  }
  terminate() { this.onmessage = null; }
}
beforeEach(() => { vi.stubGlobal("Worker", FakeWorker); });
afterEach(() => { asked = []; localStorage.clear(); vi.unstubAllGlobals(); });

const save = (state: Partial<SquadState>) =>
  localStorage.setItem(squadKey(2027), JSON.stringify({ ...emptyState, ...state }));
const saved = () => JSON.parse(localStorage.getItem(squadKey(2027))!) as SquadState;
const open = (b: ClassicSquadBoard) =>
  renderHook(() => useSquad(b, { squad: { slots: SQUAD }, final: true })).result;
const swapsAsked = () => asked.flatMap((a) => (a.kind === "swaps" ? [a] : []));

test("before Round 1: the starting cap, no trades, and nothing else", async () => {
  save({ mine: { slots: SQUAD } });
  const squad = open(board([1, 2]));
  expect([squad.current.stage, squad.current.trades]).toEqual(["start", null]);
  await waitFor(() => expect(swapsAsked()).toHaveLength(1));
  expect(swapsAsked()[0]).toMatchObject({ inputs: { rules: { cap: 2_600_000 } }, out: [], locked: [] });
});

test("from Round 2: ours, then the visitor's to fill in, then his team with its trades and money", async () => {
  const squad = open(board([5, 6], { trades: [3, 2] }));
  expect(squad.current.stage).toBe("ours");
  act(() => squad.current.act({ type: "takeOurs" }));
  expect([squad.current.stage, squad.current.trades]).toEqual(["setup", null]);
  act(() => squad.current.act({ type: "setTeam", bank: 300_000 }));
  expect([squad.current.stage, squad.current.trades]).toEqual(["team", { made: 0, left: 3, bank: 300_000 }]);
  expect(squad.current.madeTheirs).toBe(false);
  expect(squad.current.inputs.rules.cap).toBe(2_800_000);
  act(() => squad.current.act({ type: "ruleOut", id: "n" }));
  await waitFor(() => expect(swapsAsked().at(-1)).toMatchObject({ inputs: { rules: { cap: 2_800_000 } }, out: ["n"] }));
  act(() => squad.current.act({ type: "swap", slots: TRADED }));
  expect(squad.current.trades).toEqual({ made: 1, left: 2, bank: 300_000 });
  act(() => squad.current.act({ type: "useOurs" }));
  expect([squad.current.stage, squad.current.inputs.rules.cap]).toEqual(["ours", 2_600_000]);
  act(() => squad.current.act({ type: "myTeam" }));
  expect([squad.current.stage, squad.current.madeTheirs]).toEqual(["team", false]);
});

test("two trades where the board doesn't say", () => {
  save({ mine: { slots: SQUAD }, team: { round: 5, slots: SQUAD, bank: 0 } });
  expect(open(board([5, 6])).current.trades).toEqual({ made: 0, left: 2, bank: 0 });
});

test("a new round is saved as soon as the page opens", async () => {
  save({ mine: { slots: TRADED }, team: { round: 5, slots: SQUAD, bank: 9 }, bank: 7 });
  const squad = open(board([6, 7]));
  await waitFor(() => expect(saved().team).toEqual({ round: 6, slots: TRADED, bank: 7 }));
  expect(squad.current.trades).toEqual({ made: 0, left: 2, bank: 7 });
  expect(squad.current.canUndo).toBe(false);
});

test("prices moved since the last visit in the round: the bank is put right and saved", async () => {
  save({ mine: { slots: TRADED }, team: { round: 5, slots: SQUAD, bank: 100_000 }, bank: 100_000 });
  const b = board([5, 6]);
  b.players[1] = player("m", "MID", 600_000);
  const squad = open(b);
  await waitFor(() => expect(saved().bank).toBe(200_000));
  expect(squad.current.trades).toEqual({ made: 1, left: 1, bank: 200_000 });
  expect(squad.current.canUndo).toBe(false);
});

test("while ours is looked at, the round's record is the visitor's team", async () => {
  const start = new Date(Date.now() + 86_400_000).toISOString();
  save({ mine: { slots: TRADED }, team: { round: 5, slots: TRADED, bank: 0 }, captains: { 5: { captain: "n" } } });
  const squad = open(board([5, 6], { next_start: start }));
  await waitFor(() => expect(readKept(2027)[5]?.slots).toEqual(TRADED));
  const before = readKept(2027)[5];
  expect(before.captain).toBe("n");
  act(() => squad.current.act({ type: "useOurs" }));
  expect(squad.current.shown?.slots).toEqual(SQUAD);
  expect(readKept(2027)[5]).toEqual(before);
  act(() => squad.current.act({ type: "startEmpty" }));
  act(() => squad.current.act({ type: "startAgain" }));
  await waitFor(() => expect(readKept(2027)[5].slots).toEqual(SQUAD));           // no team now: ours, as before
});
