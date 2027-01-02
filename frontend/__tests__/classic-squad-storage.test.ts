import { expect, test } from "vitest";

import { readSquad, squadKey, writeSquad } from "@/lib/classic-squad/storage";
import { emptyState, type SquadState } from "@/lib/classic-squad/state";

function memory(text?: string) {
  const kept = new Map<string, string>(text === undefined ? [] : [[squadKey(2027), text]]);
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, kept };
}
const saved: SquadState = {
  version: 1, mine: { slots: { a: "DEF", b: "UTIL" } }, setting: "build", locked: ["a"], out: ["c"],
  edits: { a: { average: 95.5 }, b: { chance: 0 } }, names: { a: "A One", b: "B Two" },
  captains: { 1: { captain: "a", vice: "b" }, 4: { vice: "a" } }, emergencies: { 2: { DEF: "a" } },
};

test("a saved squad comes back as it was, under its season only", () => {
  const store = memory();
  expect(writeSquad(2027, saved, store)).toBe(true);
  expect([...store.kept.keys()]).toEqual(["btp-classic-squad-2027"]);
  expect(readSquad(2027, store)).toEqual({ state: saved, notice: "none" });
  expect(readSquad(2028, store)).toEqual({ state: emptyState, notice: "none" });
});

test("a squad saved before captains could be chosen still opens", () => {
  const before = JSON.stringify({ ...saved, captains: undefined, emergencies: undefined });
  expect(readSquad(2027, memory(before))).toEqual({ state: { ...saved, captains: {}, emergencies: {} }, notice: "none" });
});

test("our squad isn't stored, its locks are", () => {
  const store = memory();
  writeSquad(2027, { ...emptyState, locked: ["a"] }, store);
  expect(readSquad(2027, store).state).toEqual({ ...emptyState, locked: ["a"] });
});

test.each([
  ["not JSON", "{"],
  ["null", "null"],
  ["another version", JSON.stringify({ ...saved, version: 2 })],
  ["an unknown place", JSON.stringify({ ...saved, mine: { slots: { a: "BENCH" } } })],
  ["two in the utility", JSON.stringify({ ...saved, mine: { slots: { a: "UTIL", b: "UTIL" } } })],
  ["no squad field", JSON.stringify({ ...saved, mine: undefined })],
  ["an unknown setting", JSON.stringify({ ...saved, setting: "toString" })],
  ["an average out of range", JSON.stringify({ ...saved, edits: { a: { average: 900 } } })],
  ["a chance that isn't a number", JSON.stringify({ ...saved, edits: { a: { chance: "1" } } })],
  ["a player both locked and ruled out", JSON.stringify({ ...saved, out: ["a"] })],
  ["captains that aren't by round", JSON.stringify({ ...saved, captains: { 1: "a" } })],
  ["an emergency for no line", JSON.stringify({ ...saved, emergencies: { 1: { WING: "a" } } })],
  ["a captain that isn't a player's id", JSON.stringify({ ...saved, captains: { 1: { captain: 5 } } })],
  ["a name that isn't text", JSON.stringify({ ...saved, names: { a: 1 } })],
])("dropped with a notice: %s", (_, text) => {
  expect(readSquad(2027, memory(text))).toEqual({ state: emptyState, notice: "reset" });
});

test("no storage, or a full one, says so", () => {
  expect(readSquad(2027, null)).toEqual({ state: emptyState, notice: "unavailable" });
  expect(writeSquad(2027, saved, null)).toBe(false);
  expect(writeSquad(2027, saved, { getItem: () => null, setItem: () => { throw new Error("full"); } })).toBe(false);
});
