import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { DraftRoom } from "@/components/mock/draft-room";
import { LEAVE_MS } from "@/components/mock/use-leaving";
import { autoPick, computerPick, engineFor, isUsersPick } from "@/lib/mock/engine";
import { writeList } from "@/lib/list/storage";
import { OWNER_KEY, readMock, readSetup, writeMock, writeSetup } from "@/lib/mock/storage";
import { isFinished, SIREN_MS } from "@/lib/mock/types";

import { board, draftOf, setup } from "./mock-fixtures";

let wide = true;
beforeEach(() => {
  localStorage.clear();
  wide = true;
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => vi.useRealTimers());
const show = () => render(<DraftRoom board={board()} />);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
/** Wait out a new draft's siren. */
const siren = () => wait(SIREN_MS);
const picks = () => readMock(2027)!.picks;

test("no saved draft: a link back to setup", () => {
  show();
  expect(screen.getByRole("link", { name: "Set up a draft" })).toHaveAttribute("href", "/fantasy/mock-draft");
});

test("a new draft runs at the chosen speed and stops at the user's pick", () => {
  writeSetup(setup({ speed: "normal" }));
  writeMock(draftOf({ position: 3 }));
  show();
  siren();
  expect(picks()).toHaveLength(0);
  wait(1000);
  expect(picks()).toHaveLength(1);
  wait(1000);
  wait(5000);
  expect(picks()).toHaveLength(2);
  expect(screen.getByText("Your pick")).toBeInTheDocument();
});

test("a saved draft opens paused; Resume carries on and Pause stops it", () => {
  writeMock({ ...draftOf(), picks: ["p1"] });
  show();
  wait(5000);
  expect(picks()).toHaveLength(1);
  fireEvent.click(button("Resume"));
  wait(1000);
  expect(picks()).toHaveLength(2);
  fireEvent.click(button("Pause"));
  wait(5000);
  expect(picks()).toHaveLength(2);
});

test("draft, skip and undo", () => {
  writeMock(draftOf());
  show();
  siren();
  fireEvent.click(button("Draft: First Player2"));
  expect(picks()).toEqual(["p2"]);
  expect(button("Draft: First Player9")).toBeDisabled();
  fireEvent.click(button("Skip to my pick"));
  expect(picks()).toHaveLength(11);
  fireEvent.click(button("Undo my pick"));
  expect(picks()).toEqual([]);
  expect(button("Undo my pick")).toBeDisabled();
});

test("the user's clock runs only while it isn't paused, then picks from the queue", () => {
  writeMock({ ...draftOf({ timer: 30 }), queue: ["p5"] });
  show();
  siren();
  expect(screen.getByRole("timer")).toHaveTextContent("30");
  wait(10_000);
  expect(screen.getByRole("timer")).toHaveTextContent("20");
  fireEvent.click(button("Pause"));
  wait(60_000);
  expect(picks()).toEqual([]);
  fireEvent.click(button("Resume"));
  wait(20_000);
  expect(picks()[0]).toBe("p5");
});

test("the queue: star, reorder, remove", () => {
  writeMock(draftOf());
  show();
  fireEvent.click(button("Queue: First Player4"));
  fireEvent.click(button("Queue: First Player6"));
  fireEvent.click(button("Queue (2)"));
  fireEvent.click(button("Move First Player6 up"));
  expect(readMock(2027)!.queue).toEqual(["p6", "p4"]);
  fireEvent.click(button("Remove from queue: First Player6"));
  expect(readMock(2027)!.queue).toEqual(["p4"]);
});

test("another tab taking the draft makes this one read-only until it's taken back", () => {
  writeMock(draftOf());
  show();
  const theirs = { ...draftOf(), picks: ["p7"] };
  writeMock(theirs);
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: OWNER_KEY, newValue: '"other"' })); });
  expect(button("Draft: First Player2")).toBeDisabled();
  wait(10_000);
  expect(picks()).toEqual(["p7"]);
  fireEvent.click(button("Use this tab"));
  expect(screen.queryByRole("button", { name: "Use this tab" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Draft: First Player7" })).toBeNull();
});

test("layout and tabs: the switch is remembered; narrow screens show one panel at a time", () => {
  writeMock(draftOf());
  const first = show();
  fireEvent.click(button("Board on top"));
  expect(screen.getByRole("region", { name: "My team" })).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem("btp-mock-draft-setup")!).layout).toBe("top");
  first.unmount();
  wide = false;
  show();
  expect(screen.queryByRole("region", { name: "Draft board" })).toBeNull();
  fireEvent.click(button("Board"));
  expect(screen.getByRole("region", { name: "Draft board" })).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Players" })).toBeNull();
});

test("the last pick leads to the results, and Draft again starts a new draft", () => {
  let d = draftOf();
  const e = engineFor(d);
  while (!isFinished(d)) d = isUsersPick(d) ? autoPick(d, e) : computerPick(d, e);
  writeMock({ ...d, picks: d.picks.slice(0, -1) });
  show();
  if (isUsersPick({ ...d, picks: d.picks.slice(0, -1) })) {
    fireEvent.click(screen.getAllByRole("button", { name: /^Draft: / })[0]);
  } else {
    fireEvent.click(button("Skip to my pick"));
  }
  expect(screen.getByRole("heading", { name: /^You finished \d of 6$/ })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /^Support the site/ })).toHaveAttribute("href", "/about/support");
  expect(screen.getByRole("link", { name: "Leave draft" })).toHaveAttribute("href", "/fantasy/mock-draft");
  const table = screen.getByRole("table", { name: "League table" });
  expect(within(table).getAllByRole("row")).toHaveLength(7);
  fireEvent.click(button("Draft again"));
  expect(readMock(2027)!.id).not.toBe(d.id);
  expect(readMock(2027)!.picks).toEqual([]);
});

test("the board tells players with the same surname apart", () => {
  const draft = draftOf();
  draft.market[0].name = "Nick Daicos";
  draft.market[1].name = "Josh Daicos";
  writeMock({ ...draft, picks: ["p1", "p2"] });
  show();
  const grid = screen.getByRole("region", { name: "Draft board" });
  expect(within(grid).getByText("N. Daicos")).toBeInTheDocument();
  expect(within(grid).getByText("J. Daicos")).toBeInTheDocument();
});

test("the arrow hides the players and brings them back; every square has its pick number", () => {
  writeMock({ ...draftOf(), picks: ["p1"] });
  show();
  const grid = () => screen.getByRole("region", { name: "Draft board" });
  const square = (pick: number) => grid().querySelector(`[data-pick="${pick}"]`);
  expect(square(7)).toHaveTextContent("2.1");
  expect(square(1)).toHaveTextContent("1.1");             // a made pick keeps its number
  expect(within(grid()).getAllByRole("img", { name: "Right to left" })).toHaveLength(6);
  fireEvent.click(button("Hide players"));
  expect(screen.getByRole("region", { name: "Players", hidden: true }).closest("[inert]")).not.toBeNull();
  expect(grid()).toBeInTheDocument();
  fireEvent.click(button("Show players"));
  expect(screen.getByRole("region", { name: "Players" }).closest("[inert]")).toBeNull();
});

test("a drafted MID/FWD can be moved to forward", () => {
  writeMock({ ...draftOf(), picks: ["p8"] });
  show();
  fireEvent.click(button("My team"));
  fireEvent.click(button("Move First Player8"));
  fireEvent.click(within(screen.getByRole("group", { name: "Move First Player8 to" })).getByRole("button", { name: "FWD" }));
  expect(readMock(2027)!.pins).toEqual({ p8: "FWD" });
});

test("the room has the colour switch and the players' club when queued", () => {
  writeMock({ ...draftOf(), queue: ["p4"] });
  show();
  expect(screen.getByRole("radio", { name: "Dark" })).toBeInTheDocument();
  fireEvent.click(button("Queue (1)"));
  expect(within(screen.getByRole("region", { name: "Queue" })).getByTitle("Carlton")).toBeInTheDocument();
});

test("the ADP column appears once a platform has figures", () => {
  writeMock(draftOf());
  const first = show();
  expect(screen.queryByRole("columnheader", { name: "ADP" })).toBeNull();
  first.unmount();
  const now = board();
  now.players[1].adp = { keeper: 4.7 };
  render(<DraftRoom board={now} />);
  expect(screen.getByRole("columnheader", { name: "ADP" })).toBeInTheDocument();
  expect(screen.getByText("4.7")).toBeInTheDocument();
});

test("the player list's heads sort it, in step with Sort by", () => {
  const now = board();
  now.players[8].last_season_avg = 130;
  writeMock(draftOf());
  render(<DraftRoom board={now} />);
  const first = () => screen.getAllByRole("button", { name: /^Draft: / })[0];
  expect(first()).toHaveAccessibleName("Draft: First Player1");
  fireEvent.click(button("2026 avg"));
  expect(first()).toHaveAccessibleName("Draft: First Player9");
  expect(screen.getByRole("columnheader", { name: "2026 avg" })).toHaveAttribute("aria-sort", "descending");
  expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveValue("last");
});

test("the band switches how picks are numbered, and remembers it", () => {
  writeMock({ ...draftOf(), picks: ["p1"] });
  show();
  const square = (pick: number) => screen.getByRole("region", { name: "Draft board" }).querySelector(`[data-pick="${pick}"]`);
  expect(square(7)).toHaveTextContent("2.1");
  fireEvent.click(button("Number picks overall"));
  expect(square(7)).toHaveTextContent("#7");
  expect(square(1)).toHaveTextContent("#1");
  expect(readSetup().numbers).toBe("overall");
  fireEvent.click(button("Number picks by round"));
  expect(square(7)).toHaveTextContent("2.1");
});

test("History lists the picks made, latest first, and who made them", () => {
  writeMock({ ...draftOf(), picks: ["p1", "p2"] });        // six teams, the user first
  show();
  fireEvent.click(button("History"));
  const rows = within(screen.getByRole("region", { name: "History" })).getAllByRole("listitem");
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent(/^1\.2.* drafted by Team 2/);
  expect(rows[1]).toHaveTextContent(/^1\.1.* drafted by you/);
});

test("with the board on top, History shares the Queue's column", () => {
  writeSetup(setup({ layout: "top" }));
  writeMock({ ...draftOf(), picks: ["p1"] });
  show();
  expect(screen.getByRole("region", { name: "Queue" })).toBeInTheDocument();
  fireEvent.click(button("History"));
  expect(screen.getByRole("region", { name: "History" })).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Queue" })).toBeNull();
  expect(screen.getByRole("region", { name: "My team" })).toBeInTheDocument();
});

test("nobody can pick until the siren is over; Pause stops it and Resume starts it again", () => {
  writeMock(draftOf({ timer: 30 }));                       // the user has the first pick
  show();
  expect(screen.getByText("Starting")).toBeInTheDocument();
  expect(screen.queryByText("Your pick")).toBeNull();
  expect(screen.queryByRole("timer")).toBeNull();
  expect(button("Draft: First Player2")).toBeDisabled();
  wait(SIREN_MS - 100);
  fireEvent.click(button("Pause"));
  wait(10_000);
  expect(screen.getByText("Starting")).toBeInTheDocument();
  fireEvent.click(button("Resume"));
  wait(SIREN_MS - 100);
  expect(screen.getByText("Starting")).toBeInTheDocument();
  wait(100);
  expect(screen.getByText("Your pick")).toBeInTheDocument();
  expect(button("Draft: First Player2")).toBeEnabled();
});

test("Skip to my pick doesn't wait for the siren", () => {
  writeMock(draftOf({ position: 3 }));
  show();
  fireEvent.click(button("Skip to my pick"));
  expect(picks()).toHaveLength(2);
  expect(screen.getByText("Your pick")).toBeInTheDocument();
});

test("the sound switch is remembered", () => {
  writeMock(draftOf());
  show();
  fireEvent.click(button("Turn sound off"));
  expect(readSetup().sound).toBe(false);
  fireEvent.click(button("Turn sound on"));
  expect(readSetup().sound).toBe(true);
});

test("a drafted player's row says who took him before it goes, and nobody can be drafted while it does", () => {
  writeMock({ ...draftOf({ position: 2 }) });
  show();
  siren();
  wait(1000);                                              // Team 1's pick; then it's the user's
  const [taken] = picks();
  const row = () => document.querySelector("[data-leaving]");
  expect(row()).toHaveTextContent("Team 1");
  expect(row()).toHaveTextContent(taken.replace("p", "Player"));
  const next = () => screen.getAllByRole("button", { name: /^Draft: / })[0];
  expect(next()).toBeDisabled();
  wait(LEAVE_MS);
  expect(row()).toBeNull();
  expect(next()).toBeEnabled();
  fireEvent.click(next());
  expect(row()).toHaveTextContent("Your pick");
  fireEvent.click(button("Undo my pick"));
  expect(row()).toBeNull();
});

test("the queue shows who took a queued player too, in his place", () => {
  writeMock({ ...draftOf(), queue: ["p4", "p5", "p6"] });
  show();
  siren();
  fireEvent.click(button("Queue (3)"));
  const items = () => within(screen.getByRole("region", { name: "Queue" })).getAllByRole("listitem", { hidden: true });
  fireEvent.click(button("Draft from queue: First Player5"));
  expect(items()).toHaveLength(3);
  expect(items()[1]).toHaveTextContent("Your pick");
  expect(readMock(2027)!.queue).toEqual(["p4", "p6"]);
  fireEvent.click(button("Pause"));
  wait(LEAVE_MS);
  expect(items()).toHaveLength(2);
});

test("the player list opens in setup's order, or market order when its pre-draft list is gone", () => {
  const first = () => document.querySelector("tr[data-player]")!.getAttribute("data-player");
  const sort = () => screen.getByRole("combobox", { name: "Sort by" });
  writeMock({ ...draftOf(), picks: ["p1"] });
  writeSetup(setup({ sort: "list" }));
  const gone = show();
  expect(sort()).toHaveValue("market");
  gone.unmount();
  writeList(2027, { version: 1, season: 2027, source: "avg", updatedAt: "", entries: [{ kind: "player", id: "p9", name: "Nine" }] });
  const list = show();
  expect(sort()).toHaveValue("list");
  expect(first()).toBe("First Player9");
  list.unmount();
  writeSetup(setup({ sort: "avg" }));
  show();
  expect(sort()).toHaveValue("avg");
});
