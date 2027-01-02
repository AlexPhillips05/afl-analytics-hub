import { expect, test } from "vitest";

import type { ClassicSquadPlayer } from "@/lib/api";
import {
  type Action, adder, dropUnknown, emptyState, type History, type Priced, reduce, type SquadState, start,
  UNDO_LIMIT,
} from "@/lib/classic-squad/state";
import type { Squad } from "@/lib/classic-squad/types";

const player = (id: string, positions: string[], price = 500_000): ClassicSquadPlayer => ({
  player_id: id, name: `Name ${id}`, team: "Geelong", positions, price, avg: 80, recent: [],
  gain: 0, games: [],
});
const board: Priced = {
  rounds: [1, 2],
  rules: { cap: 2_000_000, squad: { DEF: 2, MID: 2, RUC: 1, FWD: 1 } },
  players: [player("d1", ["DEF"]), player("d2", ["DEF"]), player("dm", ["DEF", "MID"]), player("m1", ["MID"]),
    player("r1", ["RUC"]), player("dear", ["FWD"], 1_000_001), player("exact", ["FWD"], 1_000_000)],
};
const ours: Squad = { slots: { d1: "DEF", m1: "MID", r1: "RUC" } };
const mine = (slots: Squad["slots"], over: Partial<SquadState> = {}): SquadState => ({
  ...emptyState, mine: { slots },
  names: Object.fromEntries(Object.keys(slots).map((id) => [id, `Name ${id}`])), ...over,
});
const run = (from: SquadState, ...actions: Action[]): History =>
  actions.reduce((h, a) => reduce(h, a, h.now.mine ?? ours, board), start(from));

test("a swap, a removal or an added player makes our squad the visitor's, with their names", () => {
  expect(run(emptyState, { type: "remove", id: "m1" }).now)
    .toEqual(mine({ d1: "DEF", r1: "RUC" }));
  expect(run(emptyState, { type: "swap", slots: { d1: "DEF", dm: "MID", r1: "RUC" } }).now)
    .toEqual(mine({ d1: "DEF", dm: "MID", r1: "RUC" }));
  expect(run(emptyState, { type: "add", id: "dm", slot: "UTIL" }).now)
    .toEqual(mine({ d1: "DEF", m1: "MID", r1: "RUC", dm: "UTIL" }));
});

test("a setting, a lock or an edit leaves our squad ours", () => {
  const h = run(emptyState, { type: "setting", name: "fast" }, { type: "lock", id: "d1" },
    { type: "edit", id: "d1", edit: { average: 100 } });
  expect(h.now).toEqual({ ...emptyState, setting: "fast", locked: ["d1"], edits: { d1: { average: 100 } } });
});

test("start empty, back to ours with locks and edits kept, and start again", () => {
  const before: SquadState = {
    ...emptyState, setting: "build", locked: ["d1"], out: ["m1"], edits: { r1: { chance: 1 } },
  };
  const empty = run(before, { type: "startEmpty" });
  expect(empty.now).toEqual({ ...before, mine: { slots: {} } });
  expect(run(empty.now, { type: "add", id: "d1", slot: "DEF" }, { type: "useOurs" }).now).toEqual(before);
  expect(run(before, { type: "startAgain" }).now).toEqual(emptyState);
});

test("ruling out a locked player unlocks him, and the reverse", () => {
  const locked = run(emptyState, { type: "lock", id: "d1" }, { type: "lock", id: "m1" }, { type: "ruleOut", id: "d1" });
  expect(locked.now).toMatchObject({ locked: ["m1"], out: ["d1"] });
  expect(run(locked.now, { type: "lock", id: "d1" }).now).toMatchObject({ locked: ["m1", "d1"], out: [] });
  expect(run(locked.now, { type: "allow", id: "d1" }, { type: "unlock", id: "m1" }).now).toEqual(emptyState);
});

test("locks and ruling out do nothing to the visitor's own squad", () => {
  const own = mine({ d1: "DEF" }, { locked: ["d1"], out: ["m1"] });
  for (const a of [{ type: "lock", id: "r1" }, { type: "ruleOut", id: "d1" }, { type: "unlock", id: "d1" },
    { type: "allow", id: "m1" }] as Action[]) {
    expect(run(own, a)).toEqual(start(own));
  }
});

test("edits: in range only, both numbers replaced together, null for ours", () => {
  const edit = (from: SquadState, e: { average?: number; chance?: number } | null) =>
    run(from, { type: "edit", id: "d1", edit: e });
  for (const bad of [{ average: 0 }, { average: -5 }, { average: 200.1 }, { average: NaN }, { chance: -0.1 },
    { chance: 1.1 }, { chance: NaN }, { average: 90, chance: 2 }]) {
    expect(edit(emptyState, bad).past).toHaveLength(0);
  }
  const both = edit(emptyState, { average: 200, chance: 0 });
  expect(both.now.edits).toEqual({ d1: { average: 200, chance: 0 } });
  const one = edit(both.now, { chance: 1 });
  expect(one.now.edits).toEqual({ d1: { chance: 1 } });
  expect(edit(one.now, { chance: 1 }).past).toHaveLength(0);
  expect(edit(one.now, null).now.edits).toEqual({});
  expect(edit(one.now, {}).now.edits).toEqual({});
  expect(run(emptyState, { type: "edit", id: "gone", edit: { average: 90 } }).past).toHaveLength(0);
});

test("adding is refused for a full place, a wrong position, a player already in or a price over what's left", () => {
  const two: Squad = { slots: { d1: "DEF", d2: "DEF" } };
  expect(adder(board, two, "DEF")("dm")).toBe("full");
  expect(adder(board, two, "MID")("dm")).toBeNull();
  expect(adder(board, two, "FWD")("dm")).toBe("position");
  expect(adder(board, two, "UTIL")("d1")).toBe("in");
  expect(adder(board, two, "MID")("nobody")).toBe("unknown");
  expect(adder(board, two, "FWD")("dear")).toBe("price");       // $1m left: a dollar short
  expect(adder(board, two, "FWD")("exact")).toBeNull();
  expect(adder(board, { slots: { dm: "UTIL" } }, "UTIL")("m1")).toBe("full");
  const own = mine(two.slots);
  expect(run(own, { type: "add", id: "dm", slot: "DEF" })).toEqual(start(own));
  expect(run(own, { type: "add", id: "dear", slot: "FWD" })).toEqual(start(own));
});

test("adding with no squad on screen changes nothing", () => {
  const h = start(emptyState);
  expect(reduce(h, { type: "add", id: "d1", slot: "DEF" }, null, board)).toBe(h);
});

test("a player no longer priced doesn't fill a place or spend money", () => {
  const own = mine({ gone: "DEF", d1: "DEF" });
  expect(run(own, { type: "add", id: "d2", slot: "DEF" }).now).toEqual(mine({ d1: "DEF", d2: "DEF" }));
});

test("players no longer priced leave the squad, locks, players ruled out and edits; squad players are named", () => {
  const saved = mine({ d1: "DEF", gone: "MID" }, {
    locked: ["gone2", "d1"], out: ["gone3", "m1"], edits: { gone4: { average: 90 }, d1: { chance: 1 } },
  });
  expect(dropUnknown(saved, board.players)).toEqual({
    state: mine({ d1: "DEF" }, { locked: ["d1"], out: ["m1"], edits: { d1: { chance: 1 } } }), gone: ["Name gone"],
  });
  const ourSquad: SquadState = { ...emptyState, locked: ["gone"] };
  expect(dropUnknown(ourSquad, board.players)).toEqual({ state: emptyState, gone: [] });
  const fine = mine({ d1: "DEF" });
  expect(dropUnknown(fine, board.players).state).toBe(fine);
});

test("undo goes back through every action", () => {
  const actions: Action[] = [
    { type: "setting", name: "build" }, { type: "lock", id: "d1" }, { type: "ruleOut", id: "m1" },
    { type: "unlock", id: "d1" },
    { type: "allow", id: "m1" }, { type: "edit", id: "d1", edit: { average: 90 } }, { type: "remove", id: "m1" },
    { type: "swap", slots: { dm: "DEF" } }, { type: "useOurs" }, { type: "startEmpty" },
    { type: "add", id: "d1", slot: "DEF" },
    { type: "startAgain" },
  ];
  let h = start(emptyState);
  const seen = [h.now];
  for (const a of actions) {
    h = reduce(h, a, h.now.mine ?? ours, board);
    expect(h.now, a.type).not.toEqual(seen.at(-1));
    seen.push(h.now);
  }
  for (const before of seen.slice(0, -1).reverse()) {
    h = reduce(h, { type: "undo" }, null, board);
    expect(h.now).toEqual(before);
  }
  expect(reduce(h, { type: "undo" }, null, board)).toBe(h);
});

test("an action that changes nothing adds no step to undo", () => {
  const h = start(emptyState);
  const nothing: Action[] = [
    { type: "setting", name: "balanced" }, { type: "unlock", id: "d1" }, { type: "edit", id: "d1", edit: null },
    { type: "swap", slots: { ...ours.slots } }, { type: "remove", id: "d2" },
    { type: "useOurs" }, { type: "startAgain" },
  ];
  for (const a of nothing) {
    expect(reduce(h, a, ours, board), a.type).toBe(h);
  }
});

test("undo keeps the latest 50 steps", () => {
  const h = run(emptyState, ...Array.from({ length: UNDO_LIMIT + 5 }, (_, i): Action =>
    ({ type: "edit", id: "d1", edit: { average: i + 1 } })));
  expect(h.past).toHaveLength(50);
  expect(h.past[0].edits).toEqual({ d1: { average: 5 } });
});

test("emergencies: one line each, by round, and back to ours", () => {
  const at = (line: "MID" | "RUC", id: string | null) => ({ type: "emergency", round: 1, line, id }) as const;
  let h = reduce(start(emptyState), at("MID", "m1"), ours, board);
  expect(h.now.emergencies).toEqual({ 1: { MID: "m1" } });
  h = reduce(h, at("RUC", "m1"), ours, board);
  expect(h.now.emergencies).toEqual({ 1: { RUC: "m1" } });
  expect(reduce(h, at("RUC", "m1"), ours, board)).toBe(h);
  expect(reduce(h, at("RUC", null), ours, board).now.emergencies).toEqual({});
  expect(dropUnknown({ ...emptyState, emergencies: { 1: { MID: "old" } } }, board.players).state.emergencies).toEqual({});
});

test("captains: chosen by round, one player never both, and back to ours; the squad stays ours", () => {
  const pick = (mark: "captain" | "vice", id: string | null, round = 1): Action => ({ type: "captain", round, mark, id });
  const h = run(emptyState, pick("captain", "d1"), pick("vice", "m1"), pick("captain", "m1"), pick("vice", "r1", 2));
  expect(h.now).toEqual({ ...emptyState, captains: { 1: { captain: "m1" }, 2: { vice: "r1" } } });
  expect(h.past).toHaveLength(4);
  expect(reduce(h, pick("captain", null), ours, board).now.captains).toEqual({ 2: { vice: "r1" } });
  expect(reduce(h, { type: "ourCaptains", round: 2 }, ours, board).now.captains).toEqual({ 1: { captain: "m1" } });
  for (const same of [pick("captain", "m1"), pick("captain", "d2"), { type: "ourCaptains", round: 7 } as Action]) {
    expect(reduce(h, same, ours, board)).toBe(h);                // the same again, not in the squad, nothing chosen
  }
  expect(reduce(h, { type: "startAgain" }, ours, board).now).toEqual(emptyState);
});

test("a captain who is no longer priced is forgotten", () => {
  const { state } = dropUnknown({ ...emptyState, captains: { 1: { captain: "old", vice: "d1" }, 2: { vice: "old" } } },
    board.players);
  expect(state.captains).toEqual({ 1: { vice: "d1" } });
});
