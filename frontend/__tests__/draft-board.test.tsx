import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import { DraftBoard, draftExport, draftView } from "@/components/draft/draft-board";
import type { FantasyBoard, FantasyPlayerRow } from "@/lib/api";
import { parseCsv } from "@/lib/draft/csv";
import { draftKey } from "@/lib/draft/storage";
import { emptyDraft } from "@/lib/draft/types";
import { parseFantasyParams } from "@/lib/fantasy";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
beforeEach(() => localStorage.clear());

const row = (i: number, positions: string[], avg: number): FantasyPlayerRow => ({
  player_id: `p${i}`, name: `Player ${i}`, team: "Carlton", positions, position_fallback: false, games_so_far: 0,
  avg_so_far: null, expected_games_remaining: 20, expected_rest_avg: avg, expected_season_avg: avg,
  expected_season_total: avg * 20, season_avg_p10: avg - 10, season_avg_p90: avg + 10, season_total_p10: 0,
  season_total_p90: 0, chance_next: 0.9, af_proj_avg: null, af_status: null, ppr: 0, vorp: 0, vorp_position: null, rank: i + 1,
});
const list = [row(0, ["MID"], 110), row(1, ["MID"], 100), row(2, ["DEF"], 90), row(3, ["MID"], 95), row(4, ["DEF"], 70)];
const board: FantasyBoard = {
  season: 2027, round: -1, source: "live", remaining_rounds: 20,
  settings: { league_size: 6, def: 1, mid: 1, ruc: 1, fwd: 1, bench: 0, sort: "vorp" }, players: list,
};
const params = parseFantasyParams({ draft: "1", sort: "vorp", league_size: "6", def: "1", mid: "1", ruc: "1", fwd: "1", bench: "0" });
const names = () => screen.getAllByRole("row").filter((r) => r.hasAttribute("data-player")).map((r) => r.getAttribute("data-player"));

test("Taken removes a player and VORP re-ranks the rest; the mark is saved", async () => {
  const user = userEvent.setup();
  render(<DraftBoard board={board} params={params} />);
  await screen.findByRole("button", { name: "Taken: Player 0" });
  expect(names()[0]).toBe("Player 0");
  await user.click(screen.getByRole("button", { name: "Taken: Player 0" }));
  expect(names()).not.toContain("Player 0");
  expect(JSON.parse(localStorage.getItem(draftKey(2027))!).picks).toEqual([{ player_id: "p0", kind: "taken", name: "Player 0" }]);
});

test("saved marks load on arrival", async () => {
  localStorage.setItem(draftKey(2027), JSON.stringify({
    version: 1, chosen: true, picks: [{ player_id: "p1", kind: "drafted" }],
    settings: { source: "model", missing: "fill", showTaken: false }, rankings: null,
  }));
  render(<DraftBoard board={board} params={params} />);
  await screen.findByRole("button", { name: "Taken: Player 0" });
  expect(names()).not.toContain("Player 1");
});

test("the position filter applies in the browser; best tags show for open slots", async () => {
  render(<DraftBoard board={board} params={{ ...params, position: "DEF" }} />);
  await screen.findByRole("button", { name: "Taken: Player 2" });
  expect(names()).toEqual(["Player 2", "Player 4"]);
  const first = screen.getAllByRole("row").find((r) => r.getAttribute("data-player") === "Player 2")!;
  expect(within(first).getByText("Best DEF")).toBeInTheDocument();
});

test("draft mode sorts by last season's average too", async () => {
  const lasts = [80, 120, 60, null, 100];
  const withLast = { ...board, players: list.map((r, i) => ({ ...r, last_season_avg: lasts[i] })) };
  render(<DraftBoard board={withLast} params={{ ...params, sort: "last" }} />);
  await screen.findByRole("button", { name: "Taken: Player 0" });
  expect(names()).toEqual(["Player 1", "Player 4", "Player 0", "Player 2", "Player 3"]);
});

test("Draft marks a player as yours", async () => {
  const user = userEvent.setup();
  render(<DraftBoard board={board} params={params} />);
  await user.click(await screen.findByRole("button", { name: "Draft: Player 2" }));
  await act(async () => {});
  expect(JSON.parse(localStorage.getItem(draftKey(2027))!).picks).toEqual([{ player_id: "p2", kind: "drafted", name: "Player 2" }]);
  expect(names()).not.toContain("Player 2");
});

test("draft export: the rows shown, with status, taken in place when shown", () => {
  const state = { ...emptyDraft(), chosen: true, picks: [{ player_id: "p0", kind: "taken" as const }],
    settings: { ...emptyDraft().settings, showTaken: true } };
  const file = draftExport(draftView(board, params, state), params, board, state);
  const rows = parseCsv(file.csv);
  expect(rows[0].at(-1)).toBe("status");
  expect(rows.find((r) => r[1] === "Player 0")!.at(-1)).toBe("taken");
  expect(file.name).toBe("behind-the-posts-fantasy-2027-preseason.csv");
});

test("first time in a season, the chooser asks; Model rankings answers it", async () => {
  const user = userEvent.setup();
  render(<DraftBoard board={board} params={params} />);
  await user.click(await screen.findByRole("button", { name: "Model rankings" }));
  expect(screen.queryByRole("button", { name: "Model rankings" })).toBeNull();
  expect(JSON.parse(localStorage.getItem(draftKey(2027))!).chosen).toBe(true);
});

test("the page's VORP basis drives the draft pool", () => {
  const state = { ...emptyDraft(), chosen: true };
  const perGame = draftView(board, { ...params, basis: "game" }, state);
  expect(perGame.pool.rows.find((r) => r.player_id === "p0")!.ppr).toBe(110);
});

test("with a saved list and source list: sort heads are plain text and Edit list sits by the Rankings choice", async () => {
  localStorage.setItem("btp-fantasy-list-2027", JSON.stringify({
    version: 1, season: 2027, source: "avg", updatedAt: "x",
    entries: [{ kind: "player", id: "p4", name: "Player 4" }, { kind: "tier", key: "t" }, { kind: "player", id: "p0", name: "Player 0" }],
  }));
  localStorage.setItem(draftKey(2027), JSON.stringify({
    version: 1, chosen: true, picks: [], settings: { source: "list", missing: "fill", showTaken: false }, rankings: null,
  }));
  render(<DraftBoard board={board} params={params} />);
  expect(await screen.findByRole("link", { name: "Edit list" })).toBeInTheDocument();
  expect(screen.queryByText("Sorted by My list")).toBeNull();
  expect(names().slice(0, 2)).toEqual(["Player 4", "Player 0"]);
  expect(screen.queryByRole("link", { name: "Proj avg" })).toBeNull();
  expect(screen.queryByRole("link", { name: "VORP" })).toBeNull();
  expect(screen.getByRole("link", { name: "Edit list" })).toHaveAttribute("href", expect.stringContaining("/fantasy/list"));
});

const saveList = () => localStorage.setItem("btp-fantasy-list-2027", JSON.stringify({
  version: 1, season: 2027, source: "avg", updatedAt: "x",
  entries: [{ kind: "player", id: "p4", name: "Player 4" }, { kind: "tier", key: "t" }, { kind: "player", id: "p0", name: "Player 0" }],
}));
const saveDraft = (picks: unknown[], showTaken = false) => localStorage.setItem(draftKey(2027), JSON.stringify({
  version: 1, chosen: true, picks, settings: { source: "list", missing: "fill", showTaken }, rankings: null,
}));

test("source list saved but no saved list: back on the model with the gone notice", async () => {
  saveDraft([]);
  render(<DraftBoard board={board} params={params} />);
  expect(await screen.findByText(/Your pre-draft list is gone/)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Edit list" })).toBeNull();
  expect(names()[0]).toBe("Player 0");
});

test("My list with Show taken: a taken player keeps his list place, struck through, unranked", async () => {
  saveList();
  saveDraft([{ player_id: "p4", kind: "taken", name: "Player 4" }], true);
  render(<DraftBoard board={board} params={params} />);
  await screen.findByRole("link", { name: "Edit list" });
  expect(names().slice(0, 2)).toEqual(["Player 4", "Player 0"]);
  const taken = screen.getAllByRole("row").find((r) => r.getAttribute("data-player") === "Player 4")!;
  expect(taken).toHaveAttribute("data-status", "taken");
  expect(taken.querySelector(".line-through")).not.toBeNull();
  expect(within(taken).queryByText("1")).toBeNull();
  const next = screen.getAllByRole("row").find((r) => r.getAttribute("data-player") === "Player 0")!;
  expect(within(next).getByText("1")).toBeInTheDocument();
});

test("My list caption says ranked by the pre-draft list; no head is the active sort", async () => {
  saveList();
  saveDraft([]);
  render(<DraftBoard board={board} params={params} />);
  await screen.findByRole("link", { name: "Edit list" });
  const caption = document.querySelector("caption")!;
  expect(caption.textContent).toContain("ranked by your pre-draft list, in your tiers");
  expect(caption.textContent).not.toContain("VORP, in tiers");
  expect(document.querySelectorAll("thead th.text-ink").length).toBe(0);
});
