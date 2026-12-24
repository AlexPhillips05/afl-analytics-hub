import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { RolesGrid } from "@/components/roles-grid";
import type { RoleBoard } from "@/lib/api";
import { parseRolesParams } from "@/lib/roles";

const board = (stat: RoleBoard["stat"]): RoleBoard => ({
  season: 2026, stat, team: null,
  rounds: [{ round: 0, label: "OR" }, { round: 1, label: "R1" }, { round: 2, label: "R2" }],
  players: [{
    player_id: "p1", name: "Nick Daicos", team: "Collingwood", games: 2, avg_share: stat === "kickins" ? 0.79 : 0.82, avg_count: 24.5,
    play_on_pct: stat === "kickins" ? 0.75 : null, hitout_pct: stat === "ruck" ? 0.42 : null, total: 49,
    total_play_on: stat === "kickins" ? 6 : null, total_hitouts: stat === "ruck" ? 20 : null,
    cells: [
      { round: 0, status: "bye", count: null, share: null, play_on: null, hitouts: null },
      { round: 1, status: "played", count: stat === "kickins" ? 5 : 26, share: stat === "kickins" ? 0.83 : 0.9, play_on: stat === "kickins" ? 4 : null, hitouts: stat === "ruck" ? 12 : null },
      { round: 2, status: "dnp", count: null, share: null, play_on: null, hitouts: null },
    ],
  }],
});

test("CBA grid shows the season share, each round's share, and bye / DNP marks", () => {
  const b = board("cba");
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "cba" })} />);
  const row = screen.getByRole("row", { name: /Nick Daicos/ });
  expect(within(row).getByText("82%")).toBeInTheDocument();
  expect(within(row).getByText("90%")).toBeInTheDocument();
  expect(within(row).getByLabelText("Opening Round: bye")).toBeInTheDocument();
  expect(within(row).getByLabelText("R2: did not play")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: /Avg/ })).toBeInTheDocument();
});

test("Count switch shows counts", () => {
  const b = board("cba");
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "cba", show: "count" })} />);
  const row = screen.getByRole("row", { name: /Nick Daicos/ });
  expect(within(row).getByText("24.5")).toBeInTheDocument();
  expect(within(row).getByText("26")).toBeInTheDocument();
});

test("kick-in grid shows KI/game, PO% and kick-ins/played on", () => {
  const b = board("kickins");
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "kickins" })} />);
  expect(screen.getByRole("columnheader", { name: /PO%/ })).toBeInTheDocument();
  const row = screen.getByRole("row", { name: /Nick Daicos/ });
  expect(within(row).getByText("75%")).toBeInTheDocument();
  expect(within(row).getByLabelText("R1: 5 kick-ins, 4 played on")).toHaveTextContent(/^54$/);   // 5 over 4
});

test("sortable heads link to the sorted URL, toggling direction on the current sort", () => {
  const b = board("cba");
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "cba", sort: "avg" })} />);
  expect(screen.getByRole("link", { name: /Avg/ })).toHaveAttribute("href", "/fantasy/data?stat=cba&sort=avg&dir=asc");
  expect(screen.getByRole("link", { name: "R1" })).toHaveAttribute("href", "/fantasy/data?stat=cba&sort=r1");
});

test("no players: a notice that says which stat", () => {
  const b = { ...board("ruck"), players: [] };
  render(<RolesGrid board={b} players={[]} params={parseRolesParams({ stat: "ruck" })} />);
  expect(screen.getByText("No players with a recorded ruck contest this season")).toBeInTheDocument();
});

test("the Player head sorts A to Z on its first click", () => {
  const b = board("cba");
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "cba" })} />);
  expect(screen.getByRole("link", { name: "Player" })).toHaveAttribute("href", "/fantasy/data?stat=cba&sort=player&dir=asc");
});

test("a key explains the shade steps and marks; kick-in cells are spoken in words", () => {
  const cba = board("cba");
  const { unmount } = render(<RolesGrid board={cba} players={cba.players} params={parseRolesParams({ stat: "cba" })} />);
  const key = screen.getByRole("list", { name: "Key to the grid" });
  for (const label of ["Under 25%", "25–50%", "50–75%", "75%+", "Bye", "Didn't play"]) {
    expect(within(key).getByText(label)).toBeInTheDocument();
  }
  expect(within(key).queryByText("Kick-ins over played on")).not.toBeInTheDocument();
  unmount();
  const ki = board("kickins");
  render(<RolesGrid board={ki} players={ki.players} params={parseRolesParams({ stat: "kickins" })} />);
  const kiKey = screen.getByRole("list", { name: "Key to the grid" });
  expect(within(kiKey).getByText("Under 20%")).toBeInTheDocument();   // kick-ins' own bands, by share in both modes
  expect(within(kiKey).getByText("50%+")).toBeInTheDocument();
  expect(within(kiKey).getByText("Kick-ins over played on")).toBeInTheDocument();
  const cell = screen.getByLabelText("R1: 5 kick-ins, 4 played on");
  expect([...cell.querySelectorAll("[data-pair] > span")].map((s) => s.textContent)).toEqual(["5", "4"]);   // stacked
});

test("a short phone name keeps the initial with the surname", () => {
  const b = board("cba");
  b.players[0].name = "Jordan Newcombe";
  const { container } = render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "cba" })} />);
  expect(container.querySelector("th[scope=row] span.sm\\:hidden")?.textContent).toBe("J.\u00a0Newcombe");
});

test("kick-ins have the Share switch too: shares in the cells and the Avg column", () => {
  const b = board("kickins");
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "kickins", show: "share" })} />);
  const row = screen.getByRole("row", { name: /Nick Daicos/ });
  expect(within(row).getByText("83%")).toBeInTheDocument();
  expect(within(row).getByText("79%")).toBeInTheDocument();
  expect(within(row).queryByLabelText(/played on/)).toBeNull();
  expect(screen.getByRole("columnheader", { name: /Avg/ })).toBeInTheDocument();
});

test("cells are shaded red to green by share (never fluoro), and the club sits in the name cell", () => {
  const b = board("cba");
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "cba" })} />);
  const row = screen.getByRole("row", { name: /Nick Daicos/ });
  expect(within(row).getByText("90%").closest("td")!.className).toMatch(/\bbg-share-4\b/);
  expect(row.innerHTML).not.toMatch(/marker/);
  expect(within(row).getByRole("rowheader")).toHaveTextContent("Collingwood");
  expect(screen.queryByRole("columnheader", { name: "Club" })).toBeNull();
});

test("with no sort in the URL, Avg is the current sort (descending) and its head reverses it", () => {
  const b = board("cba");
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "cba" })} />);
  expect(screen.getByRole("columnheader", { name: /Avg/ })).toHaveAttribute("aria-sort", "descending");
  expect(screen.getByRole("link", { name: /Avg/ })).toHaveAttribute("href", "/fantasy/data?stat=cba&sort=avg&dir=asc");
});

test("fantasy points open on Count, coloured by the score; Share prints one decimal", () => {
  const b: RoleBoard = { ...board("cba"), stat: "fantasy" };
  b.players[0].cells[1] = { round: 1, status: "played", count: 112, share: 0.0634, play_on: null, hitouts: null };
  const { unmount } = render(<RolesGrid board={b} players={b.players} params={parseRolesParams({})} />);
  const key = screen.getByRole("list", { name: "Key to the grid" });
  expect(within(key).getByText("Shaded by score:")).toBeInTheDocument();
  expect(within(key).getByText("100+")).toBeInTheDocument();
  expect(screen.getByText("112").closest("td")!.className).toMatch(/\bbg-share-4\b/);   // 100+
  unmount();
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ show: "share" })} />);
  expect(screen.getByText("6.3%").closest("td")!.className).toMatch(/\bbg-share-4\b/);  // 6%+
});

test("ruck contests: Count cells read contests/hitouts, with a HO% column; Share keeps the shares", () => {
  const b = board("ruck");
  const { unmount } = render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "ruck", show: "count" })} />);
  expect(screen.getByRole("columnheader", { name: /HO%/ })).toBeInTheDocument();
  const row = screen.getByRole("row", { name: /Nick Daicos/ });
  expect(within(row).getByText("42%")).toBeInTheDocument();
  expect(screen.getByLabelText("R1: 26 ruck contests, 12 hitouts")).toHaveTextContent(/^2612$/);   // 26 over 12
  expect(within(screen.getByRole("list", { name: "Key to the grid" })).getByText("Ruck contests over hitouts")).toBeInTheDocument();
  unmount();
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "ruck" })} />);
  expect(within(screen.getByRole("row", { name: /Nick Daicos/ })).getByText("90%")).toBeInTheDocument();
  expect(screen.queryByLabelText(/hitouts/)).toBeNull();
});

test("a cut All clubs grid ends with Show more and how many are left", () => {
  const b = board("cba");
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "cba" })} total={450} />);
  expect(screen.getByRole("link", { name: "Show 200 more (449 not shown)" })).toHaveAttribute("href", "/fantasy/data?stat=cba&limit=400");
});

test("no Show more when every player is drawn", () => {
  const b = board("cba");
  render(<RolesGrid board={b} players={b.players} params={parseRolesParams({ stat: "cba" })} total={1} />);
  expect(screen.queryByRole("link", { name: /Show/ })).toBeNull();
});
