import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { SquadPage } from "@/components/classic/squad-page";
import type { ClassicSquadBoard, ClassicSquadPlayer } from "@/lib/api";
import type { Answer, Ask } from "@/lib/classic-squad/messages";
import { emptyState, type SquadState } from "@/lib/classic-squad/state";
import { squadKey } from "@/lib/classic-squad/storage";
import type { Squad } from "@/lib/classic-squad/types";

const ROUNDS = [1, 2, 3, 4, 5, 6, 7, 8];
const player = (
  id: string, line: string, score: number, over: Partial<ClassicSquadPlayer> = {},
): ClassicSquadPlayer => ({
  player_id: id, name: `Sam ${id}`, team: "Geelong", positions: [line], price: 500_000, avg: score,
  recent: [], gain: 10_000, games: ROUNDS.map(() => [1, score]), ...over,
});
/** One on field in each line, a bench defender, and the utility. */
const board = (over: Partial<ClassicSquadBoard> = {}): ClassicSquadBoard => ({
  season: 2027, round: -1, as_at: "2027-03-01T00:00:00Z", old: false,
  rules: { cap: 4_000_000, squad: { DEF: 2, MID: 1, RUC: 1, FWD: 1 }, field: { DEF: 1, MID: 1, RUC: 1, FWD: 1 },
    bye_rounds: [], bye_best: 18 },
  rounds: ROUNDS, ahead: 6, magic: 10_000, magic_ahead: ROUNDS.map(() => 10_000), sheets: [],
  fixtures: { Geelong: ROUNDS.map(() => ({ opponent: "Footscray", home: true })) },
  players: [
    player("Ash", "DEF", 90), player("Bell", "DEF", 60), player("Cox", "MID", 110), player("Dow", "RUC", 100),
    player("Eves", "FWD", 80), player("Fox", "MID", 50), player("Gill", "MID", 102, { gain: 160_000 }),
  ],
  ...over,
});
const OURS: Squad = { slots: { Ash: "DEF", Bell: "DEF", Cox: "MID", Dow: "RUC", Eves: "FWD", Fox: "UTIL" } };
/** As the server gives it. */
const FIRST = { squad: OURS, final: true };
const LATER: Squad = { slots: { Ash: "DEF", Bell: "DEF", Gill: "MID", Dow: "RUC", Eves: "FWD", Fox: "UTIL" } };

/** Answers swaps at once; holds each solve until the test answers it. */
const solves: { ask: Ask; answer: (a: Answer) => void }[] = [];
const SWAPS = { Ash: { id: "Gill", total: -2, points: -2, money: 0 } };
let broken = false;
class FakeWorker {
  onmessage: ((e: { data: Answer }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(ask: Ask) {
    if (broken) setTimeout(() => this.onerror?.());
    else if (ask.kind === "solve") solves.push({ ask, answer: (data) => act(() => this.onmessage?.({ data })) });
    else setTimeout(() => this.onmessage?.({ data: { swaps: SWAPS } }));
  }
  terminate() { this.onmessage = null; this.onerror = null; }
}
const save = (state: Partial<SquadState>) =>
  localStorage.setItem(squadKey(2027), JSON.stringify({ ...emptyState, ...state }));
const saved = () => JSON.parse(localStorage.getItem(squadKey(2027)) ?? "null") as SquadState | null;
const boxes = () => Array.from(document.querySelectorAll("[data-box]"), (b) => b.getAttribute("data-box")).sort();
const button = (name: string) => screen.getByRole("button", { name });
const close = () => waitFor(() => expect(button("Sam Ash, Geelong Cats, defender, at home to "
  + "Western Bulldogs, 90 points projected in Round 1, 100% to play, $500k, toss-up")).toBeInTheDocument());

beforeEach(() => { vi.stubGlobal("Worker", FakeWorker); });
afterEach(() => {
  solves.length = 0; broken = false; localStorage.clear();
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});
/** The line over the squad (the improve block has a hidden one of its own). */
const status = () => document.querySelector("p[role=status]")!;

test("opens on our squad without solving it again, marks the close picks, and saves nothing", async () => {
  render(<SquadPage board={board()} first={FIRST} />);
  expect(boxes()).toEqual(Object.keys(OURS.slots).sort());
  expect(screen.getByText("Our suggested 30.")).toBeInTheDocument();
  await close();
  expect(screen.getByRole("button", { name: /^Sam Cox, captain/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Sam Dow, vice-captain/ })).toBeInTheDocument();
  expect(solves).toHaveLength(0);
  expect(saved()).toBeNull();
});

test("the list shows the same squad and is remembered", async () => {
  const { unmount } = render(<SquadPage board={board()} first={FIRST} />);
  await userEvent.click(button("List"));
  const row = screen.getByRole("row", { name: /Sam Cox/ });
  expect(within(row).getByText("Captain")).toBeInTheDocument();
  expect(within(row).getByText("110.0")).toBeInTheDocument();
  await userEvent.click(within(row).getByRole("button", { name: /Sam Cox|S\. Cox/ }));
  expect(within(row).getByRole("button")).toHaveAttribute("aria-pressed", "true");
  unmount();
  render(<SquadPage board={board()} first={FIRST} />);
  expect(button("List")).toHaveAttribute("aria-pressed", "true");
});

test("a new setting keeps the old squad until the next is solved, then says the cost; Undo is instant", async () => {
  render(<SquadPage board={board()} first={FIRST} />);
  await close();
  await userEvent.click(button("Build value"));
  expect(status()).toHaveTextContent("Working out the best squad…");
  expect(boxes()).toContain("Cox");
  await waitFor(() => expect(solves).toHaveLength(1));
  solves[0].answer({ squad: LATER });
  await waitFor(() => expect(boxes()).toContain("Gill"));
  // The captain's ten points count twice; the next best captain is two behind.
  expect(status()).toHaveTextContent(
    "Build value: 16 fewer points a round, $150k more squad value. 1 in, 1 out.");
  expect(screen.getByText("In:").parentElement).toHaveTextContent("In: Sam Gill");
  expect(screen.getByText("Out:").parentElement).toHaveTextContent("Out: Sam Cox");
  expect(saved()?.setting).toBe("build");
  await userEvent.click(button("Undo"));
  expect(boxes()).toContain("Cox");
  expect(button("Balanced")).toHaveAttribute("aria-pressed", "true");
  expect(solves).toHaveLength(1);
});

test("changed back before the answer: the late squad isn't shown", async () => {
  render(<SquadPage board={board()} first={FIRST} />);
  await userEvent.click(button("Build value"));
  await waitFor(() => expect(solves).toHaveLength(1));
  await userEvent.click(button("Balanced"));
  solves[0].answer({ squad: LATER });
  await close();
  expect(boxes()).toContain("Cox");
});

test("start empty, then use our squad again; both can be undone", async () => {
  render(<SquadPage board={board()} first={FIRST} />);
  await userEvent.click(button("Start empty"));
  expect(screen.getByText("Your own squad.")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /^Add a/ })).toHaveLength(6);
  expect(saved()?.mine).toEqual({ slots: {} });
  await userEvent.click(button("Use our squad"));
  expect(boxes()).toHaveLength(6);
  await userEvent.click(button("Undo"));
  expect(boxes()).toHaveLength(0);
  await userEvent.click(button("Undo"));
  expect(boxes()).toHaveLength(6);
  expect(button("Undo")).toBeDisabled();
});

test("start again asks first", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<SquadPage board={board()} first={FIRST} />);
  expect(button("Start again")).toBeDisabled();
  await userEvent.click(button("Start empty"));
  await userEvent.click(button("Start again"));
  expect(boxes()).toHaveLength(0);
  await userEvent.click(button("Start again"));
  expect(boxes()).toHaveLength(6);
  expect(confirm).toHaveBeenCalledTimes(2);
});

test("a saved squad is restored, naming anyone no longer priced", async () => {
  save({ mine: { slots: { Gill: "MID", old: "DEF" } }, names: { Gill: "Sam Gill", old: "Old Mate" } });
  render(<SquadPage board={board()} first={FIRST} />);
  expect(boxes()).toEqual(["Gill"]);
  expect(screen.getByText("Your own squad.")).toBeInTheDocument();
  expect(status()).toHaveTextContent(
    "No longer priced by AFL Fantasy, so out of your squad: Old Mate.");
});

test("a saved setting is solved on opening, and isn't reported as a change", async () => {
  save({ setting: "build" });
  render(<SquadPage board={board()} first={FIRST} />);
  await waitFor(() => expect(solves).toHaveLength(1));
  solves[0].answer({ squad: LATER });
  await waitFor(() => expect(boxes()).toContain("Gill"));
  expect(status()).toBeEmptyDOMElement();
  expect(screen.queryByText("What changed")).toBeNull();
});

test("locks, players ruled out and edits go with the question", async () => {
  save({ locked: ["Fox"], out: ["Cox"], edits: { Gill: { average: 130 } } });
  render(<SquadPage board={board()} first={FIRST} />);
  await waitFor(() => expect(solves).toHaveLength(1));
  const { ask } = solves[0];
  expect(ask).toMatchObject({ kind: "solve", limits: { locked: ["Fox"], out: ["Cox"] } });
  expect(ask.inputs.players.find((p) => p.id === "Gill")?.games[0]?.score).toBeCloseTo(130);
});

test("no squad from the server: empty places, then the browser's", async () => {
  render(<SquadPage board={board()} first={null} />);
  expect(screen.getAllByText("Empty")).toHaveLength(6);
  await waitFor(() => expect(solves).toHaveLength(1));
  solves[0].answer({ squad: OURS });
  await waitFor(() => expect(boxes()).toHaveLength(6));
});

test("a solver that can't load says so, keeps the squad and can be tried again", async () => {
  broken = true;
  render(<SquadPage board={board()} first={FIRST} />);
  await userEvent.click(button("Fast start"));
  await waitFor(() => expect(status()).toHaveTextContent("We couldn't load the solver"));
  expect(boxes()).toContain("Cox");
  broken = false;
  await userEvent.click(button("Try again"));
  await waitFor(() => expect(solves).toHaveLength(1));
});

test("price figures off: no setting, no changes in price, and why", () => {
  const off = board({ ahead: null, magic: null, magic_ahead: [] });
  render(<SquadPage board={{ ...off, players: off.players.map((p) => ({ ...p, gain: null })) }} first={FIRST} />);
  expect(button("Build value")).toBeDisabled();
  expect(status()).toHaveTextContent("Our price figures are off for now");
  expect(document.querySelector("[data-change]")).toBeNull();
});

test("after Round 1 it is the best squad at today's prices; a player left out of his side is flagged", () => {
  const b = board({ rounds: [5, 6, 7, 8, 9, 10, 11, 12], ahead: 10, sheets: ["Geelong"] });
  b.players[0] = player("Ash", "DEF", 90, { games: ROUNDS.map((r) => [r === 1 ? 0 : 1, 90]) });
  render(<SquadPage board={b} first={FIRST} />);
  expect(screen.getByText("Best squad at today's prices.")).toBeInTheDocument();
  expect(screen.getByText("Points a round to R10")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Sam Ash,.*not in the side/ })).toBeInTheDocument();
});

test("adding a player from Round 2: no limit or money line before the team is set, then the bank", async () => {
  const b = board({ rounds: [5, 6, 7, 8, 9, 10, 11, 12], ahead: 10 });
  b.players[6] = player("Gill", "MID", 102, { price: 9_000_000 });
  const rest = Object.fromEntries(Object.entries(OURS.slots).filter(([id]) => id !== "Cox"));
  save({ mine: { slots: rest } });
  const { unmount } = render(<SquadPage board={b} first={FIRST} />);
  await userEvent.click(screen.getByRole("button", { name: /^Add a midfielder/ }));
  expect(await screen.findByRole("button", { name: /^Add Sam Gill/ })).toBeInTheDocument();
  expect(screen.queryByText(/left for 1 place/)).toBeNull();
  unmount();
  save({ mine: { slots: rest }, team: { round: 5, slots: OURS.slots, bank: 100_000 }, bank: 600_000 });
  render(<SquadPage board={b} first={FIRST} />);
  await userEvent.click(screen.getByRole("button", { name: /^Add a midfielder/ }));
  expect(await screen.findByText(/\$600k left for 1 place; dearer players aren't listed\./)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Add Sam Cox/ })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Add Sam Gill/ })).toBeNull();
});
