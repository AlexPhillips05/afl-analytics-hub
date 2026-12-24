import { describe, expect, test } from "vitest";

import { bestAvailable, bestByOrder, bestTags, eligibleGroups, placeTeam, type TeamMember } from "@/lib/draft/team";
import type { League } from "@/lib/draft/vorp";

const league: League = { leagueSize: 10, starters: { DEF: 1, MID: 2, RUC: 1, FWD: 1 }, bench: 1 };
const m = (playerId: string, positions: string[], pin?: TeamMember["pin"]): TeamMember => ({ playerId, positions, pin });
const where = (team: ReturnType<typeof placeTeam>, id: string) => team.slots.find((s) => s.playerId === id)?.group;

describe("placeTeam", () => {
  test("slots: the league's starters for one team plus bench", () => {
    const team = placeTeam([], league);
    expect(team.slots.map((s) => s.group)).toEqual(["DEF", "MID", "MID", "RUC", "FWD", "BENCH"]);
    expect(team.needs).toEqual({ DEF: 1, MID: 2, RUC: 1, FWD: 1, FLEX: 0 });
    expect(team.benchOpen).toBe(1);
    expect([team.filled, team.size]).toEqual([0, 6]);
  });

  test("fills as many starter slots as possible: an early DEF/MID moves to DEF for a later pure MID", () => {
    const team = placeTeam([m("dm", ["MID", "DEF"]), m("m1", ["MID"]), m("m2", ["MID"])], league);
    expect(where(team, "dm")).toBe("DEF");
    expect(where(team, "m1")).toBe("MID");
    expect(where(team, "m2")).toBe("MID");
    expect(team.needs).toEqual({ DEF: 0, MID: 0, RUC: 1, FWD: 1, FLEX: 0 });
  });

  test("earlier picks keep their first-listed position when nothing forces a move", () => {
    const team = placeTeam([m("dm", ["MID", "DEF"])], league);
    expect(where(team, "dm")).toBe("MID");
  });

  test("leftovers go to the bench, then over", () => {
    const team = placeTeam([m("r1", ["RUC"]), m("r2", ["RUC"]), m("r3", ["RUC"])], league);
    expect(where(team, "r2")).toBe("BENCH");
    expect(team.over).toEqual(["r3"]);
  });

  test("pins hold; unpinned players are placed around them", () => {
    const team = placeTeam([m("dm", ["MID", "DEF"], "MID"), m("d1", ["DEF", "MID"])], league);
    expect(where(team, "dm")).toBe("MID");
    expect(team.slots.find((s) => s.playerId === "dm")!.pinned).toBe(true);
    expect(where(team, "d1")).toBe("DEF");
  });

  test("a pin he isn't eligible for, or into a full group, is ignored", () => {
    const team = placeTeam([m("f1", ["FWD"], "DEF"), m("b1", ["MID"], "BENCH"), m("b2", ["MID"], "BENCH")], league);
    expect(where(team, "f1")).toBe("FWD");
    expect(where(team, "b1")).toBe("BENCH");
    expect(where(team, "b2")).toBe("MID");
  });
});

test("eligibleGroups", () => {
  expect(eligibleGroups(["MID", "DEF"])).toEqual(["MID", "DEF", "FLEX", "BENCH"]);
  expect(eligibleGroups([])).toEqual(["BENCH"]);
});

describe("FLEX slots", () => {
  const flexLeague: League = { leagueSize: 10, starters: { DEF: 1, MID: 1, RUC: 1, FWD: 1, FLEX: 1 }, bench: 1 };

  test("slots sit after FWD and before the bench; needs counts them", () => {
    const team = placeTeam([], flexLeague);
    expect(team.slots.map((s) => s.group)).toEqual(["DEF", "MID", "RUC", "FWD", "FLEX", "BENCH"]);
    expect(team.needs).toEqual({ DEF: 1, MID: 1, RUC: 1, FWD: 1, FLEX: 1 });
  });

  test("a MID drafted after the MID slot is full goes to FLEX before the bench", () => {
    const team = placeTeam([m("m1", ["MID"]), m("m2", ["MID"]), m("m3", ["MID"])], flexLeague);
    expect(where(team, "m1")).toBe("MID");
    expect(where(team, "m2")).toBe("FLEX");
    expect(where(team, "m3")).toBe("BENCH");
    expect(team.needs.FLEX).toBe(0);
  });

  test("a player with no positions never takes FLEX; a FLEX pin is honoured", () => {
    const team = placeTeam([m("x", []), m("d1", ["DEF"], "FLEX")], flexLeague);
    expect(where(team, "x")).toBe("BENCH");
    expect(where(team, "d1")).toBe("FLEX");
    expect(team.slots.find((s) => s.playerId === "d1")!.pinned).toBe(true);
  });

  test("matching still maximises starter slots with FLEX in play", () => {
    const team = placeTeam([m("dm", ["MID", "DEF"]), m("m1", ["MID"]), m("d1", ["DEF"])], flexLeague);
    expect(where(team, "m1")).toBe("MID");
    expect(["DEF", "FLEX"]).toContain(where(team, "dm"));          // the two of them fill DEF and FLEX between them
    expect(["DEF", "FLEX"]).toContain(where(team, "d1"));
    expect(where(team, "dm")).not.toBe(where(team, "d1"));
    expect(team.over).toEqual([]);
  });

  test("Best FLEX: highest VORP of anyone with a position; bench waits for FLEX to fill", () => {
    const replacement = { DEF: 60, MID: 80, RUC: 70, FWD: 55 };
    const available = [
      { player_id: "x", ppr: 120, vorp: 0, positions: [] },
      { player_id: "dm", ppr: 95, vorp: 35, positions: ["DEF", "MID"] },
      { player_id: "r1", ppr: 99, vorp: 29, positions: ["RUC"] },
    ];
    const partly = placeTeam([m("a", ["DEF"]), m("b", ["MID"]), m("c", ["RUC"]), m("d", ["FWD"])], flexLeague);
    const best = bestAvailable(available, replacement, partly);
    expect(best.byPosition).toEqual({ FLEX: "dm" });
    expect(best.bench).toBeNull();
    expect(bestTags(best).get("dm")).toEqual(["Best FLEX"]);
  });
});

describe("bestAvailable", () => {
  const replacement = { DEF: 60, MID: 80, RUC: 70, FWD: 55 };
  const available = [
    { player_id: "dm", ppr: 95, vorp: 35, positions: ["DEF", "MID"] },
    { player_id: "d1", ppr: 85, vorp: 25, positions: ["DEF"] },
    { player_id: "m1", ppr: 100, vorp: 20, positions: ["MID"] },
    { player_id: "r1", ppr: 90, vorp: 20, positions: ["RUC"] },
  ];

  test("per open position, measured at that position; one player can be best twice", () => {
    const best = bestAvailable(available, replacement, placeTeam([], league));
    expect(best.byPosition).toEqual({ DEF: "dm", MID: "m1", RUC: "r1" });
    expect(best.bench).toBeNull();
    expect(bestTags(best).get("dm")).toEqual(["Best DEF"]);
  });

  test("starters full: the best by VORP for the bench", () => {
    const full = placeTeam([m("a", ["DEF"]), m("b", ["MID"]), m("c", ["MID"]), m("d", ["RUC"]), m("e", ["FWD"])], league);
    const best = bestAvailable(available, replacement, full);
    expect(best.byPosition).toEqual({});
    expect(best.bench).toBe("dm");
    expect(bestTags(best).get("dm")).toEqual(["Best bench"]);
  });
});

test("a league with no positional starters fills FLEX, then bench", () => {
  const flexOnly: League = { leagueSize: 10, starters: { DEF: 0, MID: 0, RUC: 0, FWD: 0, FLEX: 2 }, bench: 1 };
  const team = placeTeam([m("a", ["DEF"]), m("b", ["RUC"]), m("c", ["MID"])], flexOnly);
  expect(team.slots.map((s) => s.group)).toEqual(["FLEX", "FLEX", "BENCH"]);
  expect(team.slots.map((s) => s.playerId)).toEqual(["a", "b", "c"]);
  expect(team.needs).toEqual({ DEF: 0, MID: 0, RUC: 0, FWD: 0, FLEX: 0 });
});

test("bestByOrder: first player in list order who fits each open slot; FLEX = first with any position", () => {
  const team = { needs: { DEF: 1, MID: 0, RUC: 1, FWD: 0, FLEX: 1 }, benchOpen: 2 } as never;
  const ordered = [{ player_id: "m", positions: ["MID"] }, { player_id: "d", positions: ["DEF"] },
    { player_id: "r", positions: ["RUC"] }, { player_id: "d2", positions: ["DEF"] }];
  expect(bestByOrder(ordered, team)).toEqual({ byPosition: { DEF: "d", RUC: "r", FLEX: "m" }, bench: null });
});

test("bestByOrder: bench = first available once starters are full", () => {
  const team = { needs: { DEF: 0, MID: 0, RUC: 0, FWD: 0, FLEX: 0 }, benchOpen: 1 } as never;
  expect(bestByOrder([{ player_id: "x", positions: ["FWD"] }], team).bench).toBe("x");
});
