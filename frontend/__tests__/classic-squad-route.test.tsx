import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import ClassicSquadPage from "@/app/fantasy/classic/page";
import type { ClassicSquadBoard } from "@/lib/api";

const mocks = vi.hoisted(() => ({ getClassicSquad: vi.fn(), firstSquad: vi.fn() }));
vi.mock("@/lib/api", async (actual) => ({ ...(await actual<object>()), getClassicSquad: mocks.getClassicSquad }));
vi.mock("@/lib/classic-squad/first", () => ({ firstSquad: mocks.firstSquad }));

const P = (id: string, price = 500_000) => ({
  player_id: id, name: `Sam ${id}`, team: "Geelong", positions: ["DEF"], price, avg: 80, recent: [],
  gain: 0, games: [[1, 80]],
});
const board = (over: Partial<ClassicSquadBoard> = {}) => ({
  season: 2027, round: 1, as_at: "2027-03-01T00:00:00Z", old: false,
  rules: { cap: 4_000_000, squad: { DEF: 2, MID: 0, RUC: 0, FWD: 0 }, field: { DEF: 2, MID: 0, RUC: 0, FWD: 0 },
    bye_rounds: [], bye_best: 18 },
  rounds: [2], ahead: null, magic: null, magic_ahead: [], sheets: [], fixtures: { Geelong: [null] },
  players: [P("a"), P("b")], ...over,
}) as unknown as ClassicSquadBoard;

beforeEach(() => {
  mocks.firstSquad.mockReset().mockResolvedValue({ slots: { a: "DEF", b: "DEF" } });
  localStorage.clear();
});

test.each([
  ["no rounds left", { rounds: [] }, "The season is over"],
  ["nobody priced", { players: [] }, "No Classic prices yet"],
])("%s: a notice, nothing solved, and a saved squad left alone", async (_, over, title) => {
  localStorage.setItem("btp-classic-squad-2027", "saved");
  mocks.getClassicSquad.mockResolvedValue(board(over));
  render(await ClassicSquadPage());
  expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  expect(mocks.firstSquad).not.toHaveBeenCalled();
  expect(localStorage.getItem("btp-classic-squad-2027")).toBe("saved");
});

/** The key the squad is mounted under. */
const keyFor = async (b: ClassicSquadBoard) => {
  mocks.getClassicSquad.mockResolvedValue(b);
  const page = await ClassicSquadPage();
  return (page.props as { children: { key: string } }).children.key;
};

test("new figures start the page again; the same ones in another order don't", async () => {
  const key = await keyFor(board());
  expect(await keyFor(board({ players: [P("b"), P("a")] as unknown as ClassicSquadBoard["players"] }))).toBe(key);
  expect(await keyFor(board({ as_at: "2027-03-08T00:00:00Z" }))).not.toBe(key);
  const dearer = [P("a", 510_000), P("b")] as unknown as ClassicSquadBoard["players"];
  expect(await keyFor(board({ players: dearer }))).not.toBe(key);
});
