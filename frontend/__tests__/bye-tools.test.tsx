import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { FantasyBoardTable } from "@/components/fantasy-board";
import { DraftRoom } from "@/components/mock/draft-room";
import { OnABye } from "@/components/on-a-bye";
import { byeLabel, byesAfter, playersOff } from "@/lib/byes";
import { fantasyExportHref, fantasyHref, parseFantasyParams } from "@/lib/fantasy";
import { byeLoads, worstBye } from "@/lib/mock/byes";
import { engineFor, skipToUser } from "@/lib/mock/engine";
import { parseSetup, readSetup, writeMock, writeSetup } from "@/lib/mock/storage";
import { type MockPlayer, totalPicks } from "@/lib/mock/types";

import { board, draftOf, row, setup } from "./mock-fixtures";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/fantasy", useSearchParams: () => new URLSearchParams() }));
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
});

const league = { leagueSize: 10, starters: { DEF: 1, MID: 2, RUC: 1, FWD: 1, FLEX: 0 }, bench: 2 };
const byes = { Carlton: [14], Essendon: [15], Sydney: [12] };
let made = 0;
const p = (team: string, ...positions: string[]): MockPlayer => ({ id: `x${made++}`, name: `Man ${made}`, team, positions });
const at = (side: MockPlayer[], round: number, l = league) => byeLoads(side, l, byes).find((x) => x.round === round)!;
/** Every spot filled: DEF, MID, MID, RUC, FWD. */
const full = () => [p("Carlton", "DEF"), p("Carlton", "MID"), p("Essendon", "MID"), p("Sydney", "RUC"), p("Essendon", "FWD")];

test("byes still to come, and their label", () => {
  const clubs = [{ team: "Carlton", byes: [5, 14] }, { team: "Sydney", byes: [2] }, { team: "Essendon", byes: [] }];
  expect(byesAfter(clubs, -1)).toEqual({ Carlton: [5, 14], Sydney: [2] });
  expect(byesAfter(clubs, 5)).toEqual({ Carlton: [14] });
  expect([byeLabel([14]), byeLabel([5, 14]), byeLabel([]), byeLabel(undefined)]).toEqual(["Bye 14", "Byes 5, 14", null, null]);
});

test("players off are the best by projected average, whatever the board's order", () => {
  const rows = [row(3, ["MID"]), row(1, ["DEF"], { team: "Sydney" }), row(2, ["MID"]), row(4, ["FWD"], { expected_season_avg: null })];
  expect(playersOff(rows, ["Carlton"]).map((x) => [x.player_id, x.rank])).toEqual([["p2", 2], ["p3", 3]]);
  expect(playersOff(rows, ["Carlton"], 1)).toHaveLength(1);
});

test("a round is short only by the spots the rest can't fill", () => {
  expect(at(full(), 14)).toMatchObject({ short: 2 });
  const covered = [...full(), p("Sydney", "DEF", "MID")];
  expect(at(covered, 14).short).toBe(1);
  expect(at([...covered, p("Sydney", "MID")], 14).short).toBe(0);
  expect(at(covered, 14).off).toHaveLength(2);
});

test("no shortage is called before the side has a full side's worth of players", () => {
  expect(at(full().slice(0, 4), 14)).toMatchObject({ short: 0 });
  expect(at([], 14)).toMatchObject({ off: [], short: 0 });
});

test("a lone ruck off isn't called short; one of two is covered; a side of rucks in FLEX still counts", () => {
  expect(at(full(), 12)).toMatchObject({ short: 0 });
  expect(at(full(), 12).off).toHaveLength(1);
  expect(at([...full(), p("Essendon", "RUC")], 12).short).toBe(0);
  const flexOnly = { ...league, starters: { DEF: 0, MID: 1, RUC: 0, FWD: 0, FLEX: 1 } };
  expect(at([p("Essendon", "MID"), p("Sydney", "RUC")], 12, flexOnly).short).toBe(1);
});

test("spots already open aren't blamed on a bye", () => {
  const noForward = [p("Essendon", "DEF"), p("Essendon", "MID"), p("Essendon", "MID"), p("Sydney", "RUC"), p("Carlton", "MID")];
  expect(at(noForward, 14).short).toBe(0);
});

test("the worst bye: most short, then most off, then the earliest", () => {
  const load = (round: number, off: number, short: number) => ({ round, off: Array.from({ length: off }, () => p("Carlton", "MID")), short });
  expect(worstBye([load(11, 4, 0), load(12, 2, 1)])!.round).toBe(12);
  expect(worstBye([load(11, 2, 0), load(12, 3, 0), load(13, 3, 0)])!.round).toBe(12);
  expect(worstBye([load(11, 0, 0)])).toBeNull();
  expect(worstBye([])).toBeNull();
});

test("byes in the URL: kept by the board's links, left out of the export", () => {
  const params = parseFantasyParams({ byes: "1" });
  expect(params.byes).toBe(true);
  expect(fantasyHref(params, { position: "DEF" })).toBe("/fantasy?position=DEF&byes=1");
  expect(fantasyHref(params, { byes: undefined })).toBe("/fantasy");
  expect(fantasyExportHref(params)).toBe("/fantasy/export");
});

test("the board shows a club's bye only when asked", () => {
  const params = parseFantasyParams({});
  const { rerender } = render(<FantasyBoardTable board={board(3)} params={params} />);
  expect(screen.queryByText("Bye 14")).toBeNull();
  rerender(<FantasyBoardTable board={board(3)} params={params} byes={{ Carlton: [14] }} />);
  expect(screen.getAllByText("Bye 14")).toHaveLength(3);
});

test("On a bye: closed, names the position, and absent in a round without byes", () => {
  const { container, rerender } = render(<OnABye round={14} clubs={["Carlton"]} players={board(40).players} position="MID" />);
  expect(container.querySelector("details")).not.toHaveAttribute("open");
  expect(screen.getByRole("heading", { name: "On a bye in Round 14", hidden: true })).toBeInTheDocument();
  expect(container.querySelector("p")).toHaveTextContent("The top 20 MID players off, by projected season average");
  expect(container.querySelectorAll("li")).toHaveLength(20);
  rerender(<OnABye round={3} clubs={[]} players={board(40).players} position="ALL" />);
  expect(container).toBeEmptyDOMElement();
});

test("the draft room: byes behind a switch that is remembered, with how many you already have off", () => {
  writeSetup(setup({ layout: "top" }));
  writeMock({ ...draftOf(), picks: ["p1"] });      // the user has seat 1
  render(<DraftRoom board={board()} byes={{ Carlton: [14] }} />);
  expect(within(screen.getByRole("list", { name: "Your byes" })).getByRole("listitem")).toHaveTextContent("Round 14: 1 off");
  expect(document.querySelector("[data-bye]")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show byes" }));
  expect(document.querySelector("[data-bye]")).toHaveTextContent("Bye 14 · you have 1");
  expect(readSetup().byes).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Hide byes" }));
  expect(document.querySelector("[data-bye]")).toBeNull();
});

test("the draft room without byes has no switch and no strip", () => {
  writeSetup(setup({ layout: "top", byes: true }));
  writeMock({ ...draftOf(), picks: ["p1"] });
  render(<DraftRoom board={board()} />);
  expect(screen.queryByRole("button", { name: /byes/ })).toBeNull();
  expect(screen.queryByRole("list", { name: "Your byes" })).toBeNull();
});

test("the results give each team its worst bye", () => {
  let draft = draftOf();
  const engine = engineFor(draft);
  while (draft.picks.length < totalPicks(draft.league)) {
    draft = skipToUser(draft, engine);
    const next = draft.market.find((m) => !draft.picks.includes(m.id))!;
    if (draft.picks.length < totalPicks(draft.league)) draft = { ...draft, picks: [...draft.picks, next.id] };
  }
  writeMock(draft);
  render(<DraftRoom board={board()} byes={{ Carlton: [14] }} />);
  expect(within(screen.getByRole("region", { name: "League table" })).getAllByText(/^Worst bye R14: 12 off, \d short$/)).toHaveLength(6);
});

test("a saved setup with a bad byes or sort value is refused", () => {
  expect(parseSetup(setup({ byes: true }))).not.toBeNull();
  expect(parseSetup({ ...setup(), byes: "yes" })).toBeNull();
  expect(parseSetup({ ...setup(), sort: "adp" })).toBeNull();
});
