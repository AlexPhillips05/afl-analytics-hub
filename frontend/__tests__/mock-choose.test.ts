import { expect, test } from "vitest";

import type { League } from "@/lib/draft/vorp";
import { benches, choose, matched, shapeOf } from "@/lib/mock/choose";
import type { MockPlayer } from "@/lib/mock/types";

const league = (over: Partial<League["starters"]> = {}, bench = 4): League =>
  ({ leagueSize: 10, starters: { DEF: 2, MID: 3, RUC: 1, FWD: 2, FLEX: 0, ...over }, bench });
/** Players best first: "MID" or "DEF/MID". */
const pool = (...positions: string[]): MockPlayer[] =>
  positions.map((p, i) => ({ id: `${i + 1}`, name: `${i + 1}`, team: "Carlton", positions: p ? p.split("/") : [] }));
const byOrder = (p: MockPlayer) => 100 + Number(p.id);
const side = (...positions: string[]) => positions.map((p) => p.split("/"));
const take = (players: MockPlayer[], roster: string[][], l = league()) => choose(players, byOrder, roster, shapeOf(l))?.id;

const STARTERS = side("DEF", "DEF", "MID", "MID", "MID", "RUC", "FWD", "FWD");

test("matched seats as many players as the slots allow, whatever the order", () => {
  expect(matched(side("DEF/MID", "DEF"), [["DEF"], ["MID"]])).toBe(2);
  expect(matched(side("DEF", "DEF"), [["DEF"], ["MID"]])).toBe(1);
});

test("a sensible interchange of four has a DEF, a MID and a FWD, at most two of one and one ruck", () => {
  const mixes = benches(league()).map((b) => b.map((s) => s[0]).sort().join(" "));
  expect(mixes.sort()).toEqual(["DEF DEF FWD MID", "DEF FWD FWD MID", "DEF FWD MID MID", "DEF FWD MID RUC"]);
});

test("an interchange of one or two has different positions and no ruck", () => {
  expect(benches(league({}, 2)).map((b) => b.map((s) => s[0]).sort().join(" ")).sort())
    .toEqual(["DEF FWD", "DEF MID", "FWD MID"]);
  expect(benches(league({}, 1)).map((b) => b[0][0]).sort()).toEqual(["DEF", "FWD", "MID"]);
  expect(benches(league({}, 0))).toEqual([[]]);
});

test("the lowest score is taken while anything fits", () => {
  expect(take(pool("MID", "DEF"), [])).toBe("1");
});

test("a team down to its last picks takes what it still needs", () => {
  const roster = [...STARTERS.slice(0, 5), ...side("FWD", "FWD", "DEF", "MID", "FWD", "MID")];   // 11 of 12, no ruck
  expect(take(pool("MID", "FWD", "DEF", "RUC"), roster)).toBe("4");
});

test("interchange cover is kept: the last spot goes to the missing position", () => {
  expect(take(pool("MID", "DEF", "FWD"), [...STARTERS, ...side("DEF", "MID", "MID")])).toBe("3");
});

test("starters come before the interchange unless a player falls a long way", () => {
  const roster = side("MID", "MID", "MID");
  expect(take(pool("MID", "DEF"), roster)).toBe("2");
  const far = pool("MID", "DEF");
  expect(choose(far, (p) => (p.id === "1" ? 100 : 130), roster, shapeOf(league()))?.id).toBe("1");
});

test("a spare ruck needs a bigger fall, and a third is never taken", () => {
  expect(take(pool("RUC", "MID"), STARTERS)).toBe("2");
  const players = pool("RUC", "MID");
  expect(choose(players, (p) => (p.id === "1" ? 100 : 140), STARTERS, shapeOf(league()))?.id).toBe("1");
  expect(choose(players, (p) => (p.id === "1" ? 1 : 140), [...STARTERS, ["RUC"]], shapeOf(league()))?.id).toBe("2");
});

test("a computer team doesn't use FLEX on a ruck", () => {
  const roster = [...STARTERS];
  expect(take(pool("RUC", "MID"), roster, league({ FLEX: 1 }))).toBe("2");
});

test("with no RUC slot, FLEX takes a ruck like anyone else, and a team's first ruck isn't a spare", () => {
  const flexOnly = league({ RUC: 0, FLEX: 1 });
  expect(take(pool("RUC", "MID"), side("DEF", "DEF", "MID", "MID", "MID", "FWD", "FWD"), flexOnly)).toBe("1");
  const flexUsed = side("DEF", "DEF", "MID", "MID", "MID", "FWD", "FWD", "MID");
  expect(take(pool("RUC", "DEF"), flexUsed, flexOnly)).toBe("1");
  expect(take(pool("RUC", "DEF"), [...flexUsed.slice(0, 7), ["RUC"]], flexOnly)).toBe("2");       // his second
});

test("with nobody who fits, a starter is filled first, then anyone", () => {
  expect(take(pool("MID", "DEF"), side("MID", "MID", "MID", "MID", "MID", "MID"))).toBe("2");
  expect(take(pool("MID"), side("MID", "MID", "MID", "MID", "MID", "MID"))).toBe("1");
  expect(take([], [])).toBeUndefined();
});
