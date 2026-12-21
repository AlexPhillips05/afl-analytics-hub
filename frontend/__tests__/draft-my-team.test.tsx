import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { DraftMyTeam } from "@/components/draft/draft-my-team";
import type { FantasyPlayerRow } from "@/lib/api";
import { placeTeam } from "@/lib/draft/team";

const league = { leagueSize: 10, starters: { DEF: 1, MID: 1, RUC: 1, FWD: 1 }, bench: 1 };
const r = (id: string, name: string, positions: string[]) =>
  ({ player_id: id, name, team: "Footscray", positions }) as FantasyPlayerRow;
const rows = new Map([["a", r("a", "Ann Def", ["DEF", "MID"])], ["b", r("b", "Bo Mid", ["MID"])], ["c", r("c", "Cy Ruck", ["RUC"])]]);

test("slots with players, open slots with the best available, needs and count", () => {
  const team = placeTeam([{ playerId: "a", positions: ["DEF", "MID"] }], league);
  render(<DraftMyTeam team={team} best={{ byPosition: { MID: "b", RUC: "c" }, bench: null }} rows={rows} offBoard={[]} dispatch={vi.fn()} />);
  expect(screen.getByText("1 of 5")).toBeInTheDocument();
  expect(screen.getByText("Needs MID RUC FWD · INT 1")).toBeInTheDocument();
  const mid = screen.getByRole("listitem", { name: "MID slot: open" });
  expect(within(mid).getByText(/Bo Mid/)).toBeInTheDocument();
});

test("a FLEX slot wears the FLEX chip; the needs line and Move menu include FLEX", async () => {
  const user = userEvent.setup();
  const flexLeague = { leagueSize: 10, starters: { DEF: 1, MID: 1, RUC: 1, FWD: 1, FLEX: 1 }, bench: 0 };
  const team = placeTeam([{ playerId: "b", positions: ["MID"] }], flexLeague);
  render(<DraftMyTeam team={team} best={{ byPosition: { FLEX: "c" }, bench: null }} rows={rows} offBoard={[]} dispatch={vi.fn()} />);
  expect(screen.getByText("Needs DEF RUC FWD FLEX")).toBeInTheDocument();
  const slot = screen.getByRole("listitem", { name: "FLEX slot: open" });
  expect(within(slot).getByText("FLEX")).toBeInTheDocument();
  expect(within(slot).getByText(/Cy Ruck/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Move Bo Mid" }));
  expect(screen.getByRole("button", { name: "FLEX" })).toBeInTheDocument();
});

test("move a player: pick a slot he can play; Unpin hands him back", async () => {
  const user = userEvent.setup();
  const dispatch = vi.fn();
  const team = placeTeam([{ playerId: "a", positions: ["DEF", "MID"] }], league);
  render(<DraftMyTeam team={team} best={{ byPosition: {}, bench: null }} rows={rows} offBoard={[]} dispatch={dispatch} />);
  await user.click(screen.getByRole("button", { name: "Move Ann Def" }));
  await user.click(screen.getByRole("button", { name: "MID" }));
  expect(dispatch).toHaveBeenCalledWith({ type: "pin", playerId: "a", group: "MID" });
});

test("a full group of pinned players offers a swap", async () => {
  const user = userEvent.setup();
  const dispatch = vi.fn();
  const team = placeTeam([{ playerId: "b", positions: ["MID"], pin: "MID" }, { playerId: "a", positions: ["DEF", "MID"] }], league);
  render(<DraftMyTeam team={team} best={{ byPosition: {}, bench: null }} rows={rows} offBoard={[]} dispatch={dispatch} />);
  await user.click(screen.getByRole("button", { name: "Move Ann Def" }));
  await user.click(screen.getByRole("button", { name: "MID (swap with Bo Mid)" }));
  expect(dispatch).toHaveBeenCalledWith({ type: "pin", playerId: "a", group: "MID", swap: { playerId: "b", group: undefined } });
});

test("players off the board are listed by saved name", () => {
  render(<DraftMyTeam team={placeTeam([], league)} best={{ byPosition: {}, bench: null }} rows={rows}
                      offBoard={[{ playerId: "zz", name: "Zed Gone" }, { playerId: "yy" }]} dispatch={vi.fn()} />);
  expect(screen.getByText("Not on the board")).toBeInTheDocument();
  expect(screen.getByText("Zed Gone")).toBeInTheDocument();
  expect(screen.getByText("Unknown player")).toBeInTheDocument();
  expect(screen.queryByText(/delisted/)).not.toBeInTheDocument();
});

test("Unpin hands the player back", async () => {
  const user = userEvent.setup();
  const dispatch = vi.fn();
  const team = placeTeam([{ playerId: "b", positions: ["MID"], pin: "MID" }], league);
  render(<DraftMyTeam team={team} best={{ byPosition: {}, bench: null }} rows={rows} offBoard={[]} dispatch={dispatch} />);
  await user.click(screen.getByRole("button", { name: "Unpin" }));
  expect(dispatch).toHaveBeenCalledWith({ type: "unpin", playerId: "b" });
});

test("a mover already in a group, with every other slot there pinned, is not offered that group or a self swap", async () => {
  const user = userEvent.setup();
  const dispatch = vi.fn();
  const big = { leagueSize: 10, starters: { DEF: 1, MID: 2, RUC: 1, FWD: 1 }, bench: 1 };
  const team = placeTeam([
    { playerId: "a", positions: ["MID", "DEF"], pin: "MID" }, { playerId: "b", positions: ["MID"], pin: "MID" },
  ], big);
  render(<DraftMyTeam team={team} best={{ byPosition: {}, bench: null }} rows={rows} offBoard={[]} dispatch={dispatch} />);
  await user.click(screen.getByRole("button", { name: "Move Ann Def" }));
  const menu = screen.getByRole("group", { name: "Move Ann Def to" });
  const names = within(menu).getAllByRole("button").map((b) => b.textContent);
  expect(names).toContain("DEF");
  expect(names).toContain("INT");
  expect(names.some((n) => n?.startsWith("MID"))).toBe(false);
});

test("an unpinned player is offered Pin here for his own group", async () => {
  const user = userEvent.setup();
  const dispatch = vi.fn();
  const team = placeTeam([{ playerId: "a", positions: ["DEF", "MID"] }], league);
  render(<DraftMyTeam team={team} best={{ byPosition: {}, bench: null }} rows={rows} offBoard={[]} dispatch={dispatch} />);
  await user.click(screen.getByRole("button", { name: "Move Ann Def" }));
  await user.click(screen.getByRole("button", { name: "Pin here (DEF)" }));
  expect(dispatch).toHaveBeenCalledWith({ type: "pin", playerId: "a", group: "DEF" });
});

test("Remove un-drafts a player from My team and from the not-on-the-board list", async () => {
  const user = userEvent.setup();
  const dispatch = vi.fn();
  const team = placeTeam([{ playerId: "a", positions: ["DEF", "MID"] }], league);
  render(<DraftMyTeam team={team} best={{ byPosition: {}, bench: null }} rows={rows} dispatch={dispatch}
                      offBoard={[{ playerId: "z", name: "Zed Gone" }]} />);
  await user.click(screen.getByRole("button", { name: "Remove Ann Def from my team" }));
  expect(dispatch).toHaveBeenCalledWith({ type: "unmark", playerId: "a" });
  await user.click(screen.getByRole("button", { name: "Remove Zed Gone from my team" }));
  expect(dispatch).toHaveBeenCalledWith({ type: "unmark", playerId: "z" });
});

test("starters wear their slot's position chip; the bench sits under an INT rule with each player's own positions", () => {
  const team = placeTeam([{ playerId: "a", positions: ["DEF", "MID"] }, { playerId: "b", positions: ["MID"] },
    { playerId: "c", positions: ["RUC"] }, { playerId: "x", positions: ["DEF", "MID"] }], league);
  const rowsWithX = new Map([...rows, ["x", r("x", "Xav Dual", ["DEF", "MID"])]]);
  render(<DraftMyTeam team={team} best={{ byPosition: {}, bench: null }} rows={rowsWithX} offBoard={[]} dispatch={vi.fn()} />);
  expect(within(screen.getByRole("listitem", { name: "DEF slot: Ann Def" })).getByText("DEF")).toBeInTheDocument();
  expect(screen.getByText("INT")).toBeInTheDocument();
  const benchSlot = within(screen.getByRole("list", { name: "Interchange" })).getByRole("listitem", { name: "INT slot: Xav Dual" });
  expect(within(benchSlot).getByText("DEF")).toBeInTheDocument();
  expect(within(benchSlot).getByText("MID")).toBeInTheDocument();
});
