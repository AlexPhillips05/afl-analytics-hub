import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/fantasy/list" }));

import { PreDraftList } from "@/components/list/pre-draft-list";
import type { FantasyBoard, FantasyPlayerRow } from "@/lib/api";
import { parseFantasyParams } from "@/lib/fantasy";
import { listKey } from "@/lib/list/storage";

const row = (id: string, name: string, positions: string[], avg: number): FantasyPlayerRow => ({
  player_id: id, name, team: "Sydney", positions, position_fallback: false, games_so_far: 0, avg_so_far: null,
  expected_games_remaining: 20, expected_rest_avg: avg, expected_season_avg: avg, expected_season_total: avg * 20,
  season_avg_p10: null, season_avg_p90: null, season_total_p10: 0, season_total_p90: 0, chance_next: 0.9,
  af_proj_avg: null, af_status: null, last_season_avg: avg - 5, last_season_games: 20, ppr: avg, vorp: avg - 80,
  vorp_position: positions[0], rank: 0, adp: { afl: null, keeper: null },
} as unknown as FantasyPlayerRow);
const board: FantasyBoard = { season: 2027, round: -1, source: "live", remaining_rounds: 24,
  settings: {} as FantasyBoard["settings"],
  players: [row("a", "Alpha One", ["MID"], 110), row("b", "Bravo Two", ["DEF", "MID"], 100), row("c", "Charlie Three", ["DEF"], 90)] };
const names = () => screen.getAllByRole("row").slice(1).map((r) => r.getAttribute("data-player")).filter(Boolean);

beforeEach(() => localStorage.clear());

describe("PreDraftList", () => {
  test("starts in model-average order with position ranks; nothing saved until a change", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    expect(await screen.findByRole("row", { name: /Alpha One/ })).toBeInTheDocument();
    expect(names()).toEqual(["a", "b", "c"]);
    expect(within(screen.getByRole("row", { name: /Bravo Two/ })).getByText("DEF 1 · MID 2")).toBeInTheDocument();
    expect(localStorage.getItem(listKey(2027))).toBeNull();
  });
  test("byes: a switch when there are byes to come, remembered, shown on every player", async () => {
    const { unmount } = render(<PreDraftList board={board} params={parseFantasyParams({})} byes={{ Sydney: [12] }} />);
    const byes = within(await screen.findByRole("group", { name: "Byes" }));
    expect(screen.queryByText("Bye 12")).toBeNull();
    await userEvent.click(byes.getByRole("button", { name: "On" }));
    expect(screen.getAllByText("Bye 12")).toHaveLength(3);
    unmount();
    const again = render(<PreDraftList board={board} params={parseFantasyParams({})} byes={{ Sydney: [12] }} />);
    expect(await screen.findAllByText("Bye 12")).toHaveLength(3);
    again.unmount();
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    await screen.findByRole("row", { name: /Alpha One/ });
    expect(screen.queryByRole("group", { name: "Byes" })).toBeNull();
  });
  test("typing a rank moves the player and saves", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    const input = await screen.findByRole("spinbutton", { name: "Rank of Charlie Three" });
    await userEvent.clear(input);
    await userEvent.type(input, "1{Enter}");
    expect(names()).toEqual(["c", "a", "b"]);
    expect(JSON.parse(localStorage.getItem(listKey(2027))!).entries[0].id).toBe("c");
  });
  test("tier break: add after a row, shown as Tier 2, removable; undo", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    await screen.findByRole("row", { name: /Alpha One/ });
    expect(screen.queryByText("Tier 1")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add tier break after Alpha One" }));
    expect(screen.getByText("Tier 2")).toBeInTheDocument();
    // A fixed "Tier 1" head above the first row: no handle, no cross.
    const first = screen.getByText("Tier 1").closest("tr")!;
    expect(first.nextElementSibling).toHaveAttribute("data-player", "a");
    expect(within(first).queryAllByRole("button")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Remove Tier 2 break" }));
    expect(screen.queryByText("Tier 2")).toBeNull();
    expect(screen.queryByText("Tier 1")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("Tier 2")).toBeInTheDocument();
  });
  test("Start from asks first; ADP options disabled with no ADP", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    await userEvent.click(await screen.findByRole("button", { name: "Start from" }));
    expect(screen.getByRole("menuitem", { name: "ADP: AFL Fantasy" })).toHaveAttribute("aria-disabled", "true");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await userEvent.click(screen.getByRole("menuitem", { name: "2026 average" }));
    expect(window.confirm).toHaveBeenCalledWith("Replace your list? This clears your order and tier breaks.");
  });
  test("Start from menu: focus moves in, arrow keys move between items, Esc closes back to the button", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    const button = await screen.findByRole("button", { name: "Start from" });
    await userEvent.click(button);
    expect(screen.getByRole("menuitem", { name: "Model average" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Model VORP" })).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(screen.getByRole("menuitem", { name: "ADP: Slyder Fantasy" })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("menuitem", { name: "Model average" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
  });
  test("a search with no match says so, with a way back", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({ q: "zzz" })} />);
    expect(await screen.findByText(/No players match/)).toHaveTextContent("No players match “zzz”");
    expect(screen.getByRole("link", { name: "Clear search" })).toHaveAttribute("href", expect.not.stringContaining("q="));
  });
  test("a saved player no longer on the board is greyed, unranked, removable; new board players flagged", async () => {
    localStorage.setItem(listKey(2027), JSON.stringify({ version: 1, season: 2027, source: "avg", updatedAt: "x",
      entries: [{ kind: "player", id: "gone", name: "Gone Guy" }, { kind: "player", id: "a", name: "Alpha One" },
        { kind: "player", id: "b", name: "Bravo Two" }] }));
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    expect(await screen.findByText("Not on the board")).toBeInTheDocument();
    expect(screen.getByText("1 new player at the bottom")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Charlie Three/ })).getByText("New")).toBeInTheDocument();
  });
  test("opening a saved list does not rewrite it", async () => {
    const saved = JSON.stringify({ version: 1, season: 2027, source: "avg", updatedAt: "x",
      entries: board.players.map((p) => ({ kind: "player", id: p.player_id, name: p.name })) });
    localStorage.setItem(listKey(2027), saved);
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    await screen.findByRole("row", { name: /Alpha One/ });
    expect(localStorage.getItem(listKey(2027))).toBe(saved);
  });
  test("Esc on the rank box restores the rank without moving the player", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    const input = await screen.findByRole("spinbutton", { name: "Rank of Charlie Three" });
    await userEvent.clear(input);
    await userEvent.type(input, "1{Escape}");
    expect(names()).toEqual(["a", "b", "c"]);
    expect(screen.getByRole("spinbutton", { name: "Rank of Charlie Three" })).toHaveValue(3);
  });
  test("on a touch screen, Enter in a rank box does not start a keyboard drag", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("coarse"), media: q, addEventListener: () => {},
      removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
      onchange: null })) as unknown as typeof window.matchMedia;
    try {
      render(<PreDraftList board={board} params={parseFantasyParams({})} />);
      const input = await screen.findByRole("spinbutton", { name: "Rank of Bravo Two" });
      await userEvent.click(input);
      await userEvent.keyboard("{Enter}");
      expect(document.body.textContent).not.toMatch(/is over|Picked up/);
      expect(names()).toEqual(["a", "b", "c"]);
      const handle = screen.getByRole("button", { name: "Move Bravo Two" });
      handle.focus();
      await userEvent.keyboard(" ");
      expect(document.body.textContent).toMatch(/Bravo Two is over/);
    } finally {
      window.matchMedia = original;
    }
  });
  test("hot and cold: marked from the row, one at a time, cleared by the same one, saved, undone, kept by a new order", async () => {
    const { unmount } = render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    await userEvent.click(await screen.findByRole("button", { name: "Hot: Bravo Two" }));
    const bravo = () => within(screen.getByRole("row", { name: /Bravo Two/ }));
    expect(bravo().getByRole("img", { name: "Marked hot" })).toBeInTheDocument();
    expect(names()).toEqual(["a", "b", "c"]);
    await userEvent.click(screen.getByRole("button", { name: "Cold: Bravo Two" }));
    expect(bravo().queryByRole("img", { name: "Marked hot" })).toBeNull();
    expect(bravo().getByRole("img", { name: "Marked cold" })).toBeInTheDocument();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await userEvent.click(screen.getByRole("button", { name: "Start from" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "2026 average" }));
    expect(bravo().getByRole("img", { name: "Marked cold" })).toBeInTheDocument();
    unmount();
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    await screen.findByRole("row", { name: /Alpha One/ });
    expect(bravo().getByRole("img", { name: "Marked cold" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cold: Bravo Two" }));
    expect(bravo().queryByRole("img")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(bravo().getByRole("img", { name: "Marked cold" })).toBeInTheDocument();
  });
  test("touch screens: no hover buttons; hold and let go opens the options, a tap or a moved finger doesn't", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("coarse"), media: q, addEventListener: () => {},
      removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
      onchange: null })) as unknown as typeof window.matchMedia;
    const wait = (ms: number) => act(() => new Promise<void>((done) => { setTimeout(done, ms); }));
    try {
      render(<PreDraftList board={board} params={parseFantasyParams({})} />);
      const row = await screen.findByRole("row", { name: /Bravo Two/ });
      expect(screen.queryByRole("button", { name: /^Hot: / })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Add tier break after / })).toBeNull();
      const target = within(row).getByRole("rowheader");
      const at = (x: number, y: number) => ({ touches: [{ clientX: x, clientY: y }] });
      fireEvent.touchStart(target, at(100, 100));
      fireEvent.touchEnd(target, { touches: [] });
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.touchStart(target, at(100, 100));
      fireEvent.touchMove(target, at(100, 140));
      await wait(350);
      fireEvent.touchEnd(target, { touches: [] });
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.touchStart(target, at(100, 100));
      await wait(350);
      fireEvent.touchEnd(target, { touches: [] });
      const sheet = within(screen.getByRole("dialog", { name: "Options for Bravo Two" }));
      await wait(80); // dnd-kit swallows clicks for 50 ms after a lifted row is let go
      await userEvent.click(sheet.getByRole("button", { name: "Cold" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(within(row).getByRole("img", { name: "Marked cold" })).toBeInTheDocument();
      await userEvent.click(within(row).getByRole("button", { name: "Options for Bravo Two" }));
      expect(screen.getByRole("button", { name: "Clear cold" })).toHaveAttribute("aria-pressed", "true");
      await userEvent.click(screen.getByRole("button", { name: "Add tier break below" }));
      expect(screen.getByText("Tier 2")).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });
  test("a position filter hides tier breaks and other positions", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({ position: "DEF" })} />);
    await screen.findByRole("row", { name: /Bravo Two/ });
    expect(names()).toEqual(["b", "c"]);
    expect(document.querySelector("[data-tier]")).toBeNull();
  });
  test("the ADP select relabels the column and is remembered", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    const header = await screen.findByRole("columnheader", { name: /^ADP/ });
    expect(header).toHaveTextContent("AFL Fantasy");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "ADP" }), "keeper");
    expect(screen.getByRole("columnheader", { name: /^ADP/ })).toHaveTextContent("Keeper Fantasy");
    expect(localStorage.getItem("btp-fantasy-adp-platform")).toBe("keeper");
    expect(Array.from(screen.getByRole("combobox", { name: "ADP" }).querySelectorAll("option"), (o) => o.textContent))
      .toEqual(["AFL Fantasy", "Keeper Fantasy", "Slyder Fantasy"]);
  });
  test("with no ADP on any platform, one line says when it arrives; it goes once a platform has ADP", async () => {
    const { unmount } = render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    expect(await screen.findByText("ADP shows once drafting opens on AFL Fantasy, Keeper Fantasy or Slyder Fantasy.")).toBeInTheDocument();
    unmount();
    const withAdp = { ...board, players: board.players.map((r, i) => ({ ...r, adp: { afl: null, keeper: i + 1 } })) };
    render(<PreDraftList board={withAdp} params={parseFantasyParams({})} />);
    await screen.findByRole("row", { name: /Alpha One/ });
    expect(screen.queryByText(/ADP shows once/)).toBeNull();
  });
  test("the league settings fold under List settings, with the ADP toggle and Start from", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    const toggle = await screen.findByRole("button", { name: /^List settings/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("group", { name: "List settings" })).toBeInTheDocument();
  });
});

describe("PreDraftList show limit", () => {
  const big: FantasyBoard = { ...board,
    players: Array.from({ length: 250 }, (_, i) => row(`p${i}`, `Player ${i}`, ["MID"], 300 - i)) };

  test("draws the top 200 by default; Show all draws the rest and is remembered", async () => {
    render(<PreDraftList board={big} params={parseFantasyParams({})} />);
    await screen.findByRole("row", { name: /Player 0$/ });
    expect(names()).toHaveLength(200);
    expect(screen.getByText(/Showing the top 200 of 250 players/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(names()).toHaveLength(250);
    expect(screen.queryByText(/Showing the top/)).toBeNull();
    expect(localStorage.getItem("btp-fantasy-list-show")).toBe("all");
  });

  test("typing a rank past the rows drawn draws enough to show him", async () => {
    render(<PreDraftList board={big} params={parseFantasyParams({})} />);
    const input = await screen.findByRole("spinbutton", { name: "Rank of Player 0" });
    await userEvent.clear(input);
    await userEvent.type(input, "240{Enter}");
    expect(names()).toHaveLength(250);
    expect(names()[239]).toBe("p0");
  });

  test("a search shows every match, past the limit", async () => {
    render(<PreDraftList board={big} params={parseFantasyParams({ q: "24" })} />);
    await screen.findByRole("row", { name: /Player 24$/ });
    // Names holding "24": 24, 124, 224 and 240-249, most past the top 200.
    expect(names()).toHaveLength(13);
    expect(names()).toContain("p249");
  });
});

describe("PreDraftList import", () => {
  const upload = async (text: string, name = "my-list.csv") => {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(input, new File([text], name, { type: "text/csv" }));
  };

  test("Import CSV replaces the order after a confirm, reports skipped rows, and Undo brings the old list back", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    await screen.findByRole("row", { name: /Alpha One/ });
    await userEvent.click(screen.getByRole("button", { name: "Import CSV" }));
    await upload("player,tier\nCharlie Three,1\nAlpha One,2\nNobody Atall,2\n");
    expect(confirm).toHaveBeenCalledWith("Replace your list with the 2 players in my-list.csv? You can undo this.");
    expect(await screen.findByText(/Imported 2 players from my-list.csv; 1 row skipped/)).toBeInTheDocument();
    expect(screen.getByText("Row 4: Nobody Atall, not on this season's board")).toBeInTheDocument();
    expect(names()).toEqual(["c", "a", "b"]);
    expect(screen.getByText("Tier 2")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Bravo Two/ })).getByText("New")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(names()).toEqual(["a", "b", "c"]);
    confirm.mockRestore();
  });

  test("a file it can't use says why and leaves the list alone", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    await screen.findByRole("row", { name: /Alpha One/ });
    await upload("rank,avg\n1,100\n");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't import that file: The file needs a player (or name) column.");
    expect(names()).toEqual(["a", "b", "c"]);
  });
});

describe("PreDraftList column sort", () => {
  test("a head sorts the view only: ranks and the saved list stay, dragging and tiers are off; a third click goes back", async () => {
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    await userEvent.click(await screen.findByRole("button", { name: "Add tier break after Alpha One" }));
    const avg = screen.getByRole("button", { name: "Proj avg" });
    await userEvent.click(avg);                               // highest first: a 110, b 100, c 90 (= list order)
    await userEvent.click(avg);                               // lowest first
    expect(names()).toEqual(["c", "b", "a"]);
    expect(screen.getByRole("columnheader", { name: /Proj avg/ })).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByText(/Sorted by Proj avg, lowest first/)).toBeInTheDocument();
    expect(screen.queryByText("Tier 2")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Add tier break/ })).toBeNull();
    expect(screen.getByRole("spinbutton", { name: "Rank of Charlie Three" })).toHaveValue(3);
    expect(JSON.parse(localStorage.getItem(listKey(2027))!).entries.map((e: { id?: string }) => e.id ?? "|"))
      .toEqual(["a", "|", "b", "c"]);
    await userEvent.click(avg);
    expect(names()).toEqual(["a", "b", "c"]);
    expect(screen.getByText("Tier 2")).toBeInTheDocument();
  });

  test("Use this order copies the sorted order into the list after a confirm, and Undo restores it", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<PreDraftList board={board} params={parseFantasyParams({})} />);
    const games = await screen.findByRole("button", { name: "2026 avg" });
    await userEvent.click(games);
    await userEvent.click(games);                             // lowest last season first: c 85, b 95, a 105
    await userEvent.click(screen.getByRole("button", { name: "Use this order" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("by last season's average"));
    expect(screen.queryByText(/Sorted by/)).toBeNull();
    expect(names()).toEqual(["c", "b", "a"]);
    expect(screen.getByRole("spinbutton", { name: "Rank of Charlie Three" })).toHaveValue(1);
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(names()).toEqual(["a", "b", "c"]);
    confirm.mockRestore();
  });
});
