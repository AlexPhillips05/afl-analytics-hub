import { expect, test } from "vitest";

import type { ClassicSquadBoard, ClassicSquadPlayer } from "@/lib/api";
import { withEdit } from "@/lib/classic-squad/edits";
import { toInputs } from "@/lib/classic-squad/inputs";

const player = (over: Partial<ClassicSquadPlayer> = {}): ClassicSquadPlayer => ({
  player_id: "a", name: "A", team: "Geelong", positions: ["DEF", "MID"], price: 500_000, avg: 80,
  recent: [90, 85], gain: 12_000, games: [[0.9, 80], null, [0.8, 75]], ...over,
});
const board = (players: ClassicSquadPlayer[], over: Partial<ClassicSquadBoard> = {}): ClassicSquadBoard => ({
  season: 2027, round: 3, as_at: "2027-04-01T00:00:00Z", old: false,
  rules: { cap: 18_400_000, squad: { DEF: 8, MID: 10, RUC: 3, FWD: 8 }, field: { DEF: 6, MID: 8, RUC: 2, FWD: 6 },
    bye_rounds: [5], bye_best: 18 },
  rounds: [4, 5, 6], ahead: 9, magic: 10_000, magic_ahead: [10_000, 9_900, 9_800], sheets: [],
  fixtures: {}, players, ...over,
});

test("the API's board in the solver's shapes", () => {
  expect(toInputs(board([player()]))).toEqual({
    rules: { cap: 18_400_000, squad: { DEF: 8, MID: 10, RUC: 3, FWD: 8 }, field: { DEF: 6, MID: 8, RUC: 2, FWD: 6 },
      byeRounds: [5], byeBest: 18 },
    rounds: [4, 5, 6], magic: 10_000,
    players: [{ id: "a", positions: ["DEF", "MID"], price: 500_000, gain: 12_000,
      games: [{ chance: 0.9, score: 80 }, null, { chance: 0.8, score: 75 }] }],
  });
});

test("no price figures: no gain, and nothing divided by nothing", () => {
  const off = toInputs(board([player({ gain: null })], { magic: null, magic_ahead: [], ahead: null }));
  expect(off.players[0].gain).toBe(0);
  expect(off.magic).toBeGreaterThan(0);
});

test("a visitor's numbers change his player only, as withEdit does", () => {
  const b = board([player(), player({ player_id: "b" })]);
  const ours = toInputs(b);
  const edited = toInputs(b, { a: { average: 100, chance: 1 } });
  expect(edited.players[1]).toEqual(ours.players[1]);
  expect(edited.players[0]).toEqual(withEdit(ours.players[0], { average: 100, chance: 1 }, [90, 85], b.magic_ahead));
  expect(edited.players[0].games[0]!.chance).toBe(1);
  expect(edited.players[0].gain).toBeGreaterThan(12_000);
});
