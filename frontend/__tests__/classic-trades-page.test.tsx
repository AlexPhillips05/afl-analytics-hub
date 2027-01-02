import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { SquadPage } from "@/components/classic/squad-page";
import type { ClassicSquadBoard, ClassicSquadPlayer } from "@/lib/api";
import type { Answer, Ask } from "@/lib/classic-squad/messages";
import { emptyState, type SquadState } from "@/lib/classic-squad/state";
import { squadKey } from "@/lib/classic-squad/storage";
import type { TradeSet, Trades } from "@/lib/classic-squad/trades";
import type { Squad } from "@/lib/classic-squad/types";

const ROUNDS = [8, 9, 10, 11, 12, 13];
const player = (
  id: string, line: string, score: number, over: Partial<ClassicSquadPlayer> = {},
): ClassicSquadPlayer => ({
  player_id: id, name: `Sam ${id}`, team: "Geelong", positions: [line], price: 500_000, avg: score,
  recent: [], gain: 0, games: ROUNDS.map(() => [1, score]), ...over,
});
const board = (over: Partial<ClassicSquadBoard> = {}): ClassicSquadBoard => ({
  season: 2027, round: 7, as_at: "2027-05-01T00:00:00Z", old: false,
  rules: { cap: 2_500_000, squad: { DEF: 2, MID: 1, RUC: 1, FWD: 1 }, field: { DEF: 1, MID: 1, RUC: 1, FWD: 1 },
    bye_rounds: [], bye_best: 18 },
  rounds: ROUNDS, trades: ROUNDS.map(() => 2), ahead: 13, magic: 10_000, magic_ahead: ROUNDS.map(() => 10_000),
  sheets: [], fixtures: { Geelong: ROUNDS.map(() => ({ opponent: "Footscray", home: true })) },
  players: [
    player("Ash", "DEF", 90), player("Bell", "DEF", 60), player("Cox", "MID", 110), player("Dow", "RUC", 100),
    player("Eves", "FWD", 80), player("Fox", "MID", 50), player("Gill", "MID", 102, { price: 540_000 }),
    player("Hay", "DEF", 88, { price: 450_000 }), player("Ide", "DEF", 86),
  ],
  ...over,
});
const MINE: Squad = { slots: { Ash: "DEF", Bell: "DEF", Cox: "MID", Dow: "RUC", Eves: "FWD", Fox: "UTIL" } };
const swapped = (to: Record<string, string>): Squad => ({
  slots: Object.fromEntries(Object.entries(MINE.slots).map(([id, slot]) => [to[id] ?? id, slot])) });
const set = (pairs: Record<string, string>, over: Partial<TradeSet> = {}, alone = true): TradeSet => ({
  trades: Object.entries(pairs).map(([out, next]) => ({
    out, in: next, alone: alone ? swapped({ [out]: next }) : null })),
  squad: swapped(pairs), total: 4.2, points: 4.2, bank: 95_000, ...over,
});
const BOTH = set({ Bell: "Hay", Fox: "Gill" });
const TRADES: Trades = {
  best: BOTH, fewer: set({ Fox: "Gill" }, { total: 3.1, bank: 45_000 }),
  others: [set({ Bell: "Ide" }, { total: 2.5, bank: 85_000 })],
};
const TEAM: Partial<SquadState> = {
  mine: MINE, team: { round: 8, slots: MINE.slots, bank: 85_000 }, bank: 85_000,
};

/** Answers swaps and places at once; holds "trades" and the rest until the test does. */
let asked: { ask: Ask; answer: (a: Answer) => Promise<void> }[] = [];
let wide = true;
class FakeWorker {
  onmessage: ((e: { data: Answer }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(ask: Ask) {
    const reply = (data: Answer) => this.onmessage?.({ data });
    if (ask.kind === "swaps") setTimeout(() => act(() => reply({ swaps: {} })));
    else if (ask.kind === "arrange") setTimeout(() => act(() => reply({ squad: ask.squad })));
    else if (ask.kind === "alternatives") setTimeout(() => act(() => reply({ alternatives: [] })));
    else asked.push({ ask, answer: (data) => act(async () => reply(data)) });
  }
  terminate() { this.onmessage = null; this.onerror = null; }
}
const tradesAsked = () => asked.flatMap((a) => (a.ask.kind === "trades" ? [{ ...a, ask: a.ask }] : []));
const question = async (n = 1) => {
  await waitFor(() => expect(tradesAsked()).toHaveLength(n), { timeout: 2500 });
  return tradesAsked()[n - 1];
};
const save = (state: Partial<SquadState>) =>
  localStorage.setItem(squadKey(2027), JSON.stringify({ ...emptyState, ...state }));
const saved = () => JSON.parse(localStorage.getItem(squadKey(2027)) ?? "null") as SquadState | null;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const no = (name: string | RegExp) => expect(screen.queryByRole("button", { name })).toBeNull();
const box = (id: string) => document.querySelector<HTMLElement>(`[data-box="${id}"]`)!;
const boxes = () => Array.from(document.querySelectorAll("[data-box]"), (b) => b.getAttribute("data-box")).sort();
const ids = (s: Squad) => Object.keys(s.slots).sort();
const status = () => document.querySelector("p[role=status]")!;
const panel = () => screen.getByRole("region", { name: "Trades for Round 8" });
const figure = (name: string) => screen.getByText(name, { selector: "dt" }).nextElementSibling!;
const show = (b = board()) => render(<SquadPage board={b} first={{ squad: MINE, final: true }} />);
const open = async (trades: Trades = TRADES, state: Partial<SquadState> = {}, b = board()) => {
  save({ ...TEAM, ...state });
  const page = show(b);
  await (await question()).answer({ trades });
  return page;
};

beforeEach(() => {
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  asked = []; wide = true; localStorage.clear();
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

test("before Round 1 nothing new is on the page, for ours or the visitor's", async () => {
  const early = board({ rounds: [1, 2, 3, 4, 5, 6], ahead: 6 });
  const { unmount } = show(early);
  expect(document.body).not.toHaveTextContent(/trade|my team/i);
  expect(button("Start empty")).toBeInTheDocument();
  unmount();
  save({ mine: MINE });
  show(early);
  expect(screen.getByRole("region", { name: "Improve this squad" })).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(/trade|my team/i);
  await userEvent.click(button("Use our squad"));              // no question asked, as now
  expect(screen.getByText("Our suggested 30.")).toBeInTheDocument();
});

test("ours from Round 2: as it was, then what trades need; starting from ours asks if it is his team", async () => {
  show();
  expect(screen.getByRole("region", { name: "Improve this squad" })).toBeInTheDocument();
  expect(screen.getByText(/Trades need your own team\./)).toBeInTheDocument();
  await userEvent.click(button("Start from ours"));
  const setup = screen.getByRole("region", { name: "Your team" });
  expect(setup).toHaveTextContent("Is this your team going into Round 8?");
  expect(within(setup).getByRole("heading", { name: "Your team" })).toHaveFocus();
  expect(figure("Bank")).toHaveTextContent("–");
  expect(screen.queryByRole("region", { name: "Improve this squad" })).toBeNull();
});

test("a team is set with its money, and is still there after a reload", async () => {
  save({ mine: MINE });                                        // an older save would have no team fields either
  const { unmount } = show();
  const field = screen.getByLabelText(/Money left/);
  expect(field).toHaveValue("");
  for (const bad of ["8.5", "-4", "abc", ""]) {
    await userEvent.clear(field);
    if (bad) await userEvent.type(field, bad);
    await userEvent.click(button("Set as my team"));
    expect(field).toHaveAccessibleDescription(/Money left is a number of thousands, like 85\./);
  }
  await userEvent.clear(field);
  await userEvent.type(field, "85000");
  await userEvent.click(button("Set as my team"));             // dollars, not thousands
  expect(field).toHaveAccessibleDescription(/Money left is a number of thousands, like 85\./);
  expect(saved()?.team).toBeNull();
  await userEvent.clear(field);
  await userEvent.type(field, "85");
  await userEvent.click(button("Set as my team"));
  expect(saved()?.team).toEqual({ round: 8, slots: MINE.slots, bank: 85_000 });
  expect(screen.getByRole("heading", { name: "Trades for Round 8" })).toHaveFocus();
  unmount();
  show();
  expect(panel()).toHaveTextContent("2 trades left");
  expect(panel()).toHaveTextContent("$85k in the bank");
  expect(figure("Bank")).toHaveTextContent("$85k");
});

test("Undo after setting the team keeps the money entered", async () => {
  save({ mine: MINE });
  show();
  const field = screen.getByLabelText(/Money left/);
  await userEvent.clear(field);
  await userEvent.type(field, "85");
  await userEvent.click(button("Set as my team"));
  await userEvent.click(button("Undo"));
  expect(screen.getByLabelText(/Money left/)).toHaveValue("85");
});

test("an older save, without any of the team's fields, opens", () => {
  const { version, mine, setting, locked, out, edits, names } = { ...emptyState, mine: MINE };
  localStorage.setItem(squadKey(2027), JSON.stringify({ version, mine, setting, locked, out, edits, names }));
  show();
  expect(boxes()).toEqual(ids(MINE));
  expect(screen.getByRole("region", { name: "Your team" })).toBeInTheDocument();
});

test("a team with places to fill in: no limit, no Fill the rest, and it can't be set yet", () => {
  wide = false;
  save({ mine: { slots: { Ash: "DEF" } } });
  show();
  expect(screen.getByRole("region", { name: "Your team" })).toHaveTextContent(
    "Fill in your 6 first. Prices have moved since Round 1, so the starting cap doesn't apply here.");
  no("Set as my team");
  no("Fill the rest");
  expect(status()).toHaveTextContent("5 places empty.");
  expect(status()).not.toHaveTextContent("$");
});

test("the best trades with reasons; both made move the count, bank and squad; Undo takes all back", async () => {
  await open();
  expect(tradesAsked()[0].ask).toMatchObject({
    ask: { count: 2, locked: [], out: [] }, inputs: { rules: { cap: 3_085_000 } } });
  const first = within(panel()).getByRole("group", { name: "Trade Sam Bell for Sam Hay" });
  expect(first).toHaveTextContent("Projected 60");
  expect(first).toHaveTextContent("Projected 88.0");
  expect(panel()).toHaveTextContent("+4.2 points a round over the rest of the season, $95k left in the bank");
  expect(panel()).toHaveTextContent("With one trade");
  expect(panel()).toHaveTextContent("Many trades are nearly this good");
  expect(box("Bell")).toHaveAccessibleName(/suggested trade out/);
  expect(box("Bell")).toHaveTextContent("Out?");
  expect(box("Ash")).not.toHaveAccessibleName(/suggested trade out/);
  await userEvent.click(button("Make both trades"));
  expect(boxes()).toEqual(ids(BOTH.squad));
  expect(panel()).toHaveTextContent("0 trades left");
  expect(panel()).toHaveTextContent("No trades left this round.");
  expect(figure("Bank")).toHaveTextContent("$95k");
  expect(status()).toHaveTextContent("2 trades made, none left. Undo or trade them back to get them back.");
  expect(panel()).toHaveTextContent("Made this round");
  expect(panel()).toHaveTextContent("Out: Sam Bell, Sam Fox");
  expect(panel()).toHaveTextContent("In: Sam Hay, Sam Gill");
  await userEvent.click(button("Undo"));
  expect(boxes()).toEqual(ids(MINE));
  expect(panel()).toHaveTextContent("2 trades left");
  expect(figure("Bank")).toHaveTextContent("$85k");
});

test("one trade alone, another set, and the status after one", async () => {
  await open();
  await userEvent.click(button("Make this trade: Sam Bell for Sam Hay"));
  expect(boxes()).toEqual(ids(swapped({ Bell: "Hay" })));
  expect(status()).toHaveTextContent("1 trade made, 1 left. Undo or trade him back to get it back.");
  await userEvent.click(button("Undo"));                        // the same team again: what was found still holds
  await userEvent.click(button("Make: Sam Bell for Sam Ide"));
  expect(boxes()).toEqual(ids(swapped({ Bell: "Ide" })));
});

test("trades that only work together say so; the list names who would go, on this round only", async () => {
  await open({ best: set({ Bell: "Hay", Fox: "Gill" }, {}, false), fewer: null, others: [] });
  expect(within(panel()).getAllByText("Only with the other trade")).toHaveLength(2);
  no(/^Make this trade/);
  await userEvent.click(button("List"));
  expect(screen.getByRole("row", { name: /Sam Bell.*suggested trade out/ })).toBeInTheDocument();
  await userEvent.click(button("Next round: Round 9"));
  expect(screen.queryByText(/suggested trade out/)).toBeNull();
});

test("a trade that fits only once a teammate changes position says so", async () => {
  const moved: Squad = { slots: { ...swapped({ Cox: "Gill" }).slots, Fox: "MID", Gill: "UTIL" } };
  await open({ best: { ...set({ Cox: "Gill" }), squad: moved }, fewer: null, others: [] });
  expect(panel()).toHaveTextContent("Move Sam Fox to MID first.");
});

test("nothing worth it: hold; a small gain says holding is fine; time and price notes", async () => {
  const { unmount } = await open({ best: null, fewer: null, others: [] });
  expect(panel()).toHaveTextContent(
    "Hold. No trade adds anything this round. Unused trades don't carry over.");
  unmount();
  asked = [];
  await open({ best: set({ Bell: "Hay" }, { total: 0.6 }), fewer: null, others: [] }, {},
    board({ old: true, ahead: null, magic_ahead: [] }));
  expect(panel()).toHaveTextContent("Small gain: holding is fine.");
  expect(panel()).toHaveTextContent("+0.6 points a round over the rest of the season, $95k left in the bank");
  expect(button("Make the trade")).toBeInTheDocument();
  expect(panel()).toHaveTextContent("Prices haven't updated since the last round, so these may change.");
  expect(panel()).toHaveTextContent("Our price figures are off for now, so these count points alone.");
});

test("out of time, or failed: said, and tried again", async () => {
  save(TEAM);
  show();
  await (await question()).answer({ failed: "timeout" });
  expect(panel()).toHaveTextContent("We ran out of time looking for trades");
  await userEvent.click(button("Try again"));
  const second = await question(2);
  expect(second.ask.limits.budget).toBeGreaterThan(0);
  await second.answer({ failed: "load" });
  expect(panel()).toHaveTextContent("Suggestions aren't available right now.");
});

test("Not him asks again without him, and he can be allowed again; Keep holds a player", async () => {
  await open();
  await userEvent.click(button("Not him: Sam Hay"));
  expect((await question(2)).ask.ask).toMatchObject({ out: ["Hay"], locked: [] });
  expect(screen.getByText("Not trading in")).toBeInTheDocument();
  await userEvent.click(button("Allow Sam Hay"));
  await userEvent.click(box("Fox"));
  no("Lock");
  no("Rule out");
  await userEvent.click(button("Keep"));
  expect(button("Stop keeping")).toBeInTheDocument();
  expect(screen.getByText("Keeping", { selector: "h2" })).toBeInTheDocument();
  await waitFor(() => expect(tradesAsked().at(-1)!.ask.ask).toMatchObject({ out: [], locked: ["Fox"] }),
    { timeout: 2500 });
  await userEvent.click(button("Stop keeping Sam Fox"));
  expect(saved()?.hold).toEqual([]);
});

test("on a phone it waits for the button; Not him is a press too, so it looks again", async () => {
  wide = false;
  save(TEAM);
  show();
  await new Promise((r) => setTimeout(r, 1200));
  expect(tradesAsked()).toHaveLength(0);
  await userEvent.click(button("Look for trades"));
  await (await question()).answer({ trades: TRADES });
  await userEvent.click(button("Not him: Sam Gill"));
  expect((await question(2)).ask.ask.out).toEqual(["Gill"]);
});

test("trades left put right by hand; more than allowed, and overspent, are said", async () => {
  save({ ...TEAM, mine: swapped({ Bell: "Hay", Fox: "Gill", Ash: "Ide" }),
    team: { ...TEAM.team!, allowed: 2, bank: 0 }, bank: 0 });
  const b = board();
  b.players[6] = player("Gill", "MID", 102, { price: 590_000 });
  show(b);
  expect(panel()).toHaveTextContent("3 trades, 2 allowed");
  expect(panel()).toHaveTextContent("$40k over: trade somebody back or for less.");
  expect(figure("Bank")).toHaveTextContent("−$40k");
  expect(panel()).not.toHaveTextContent("Hold.");
  expect(button("One fewer")).toHaveAttribute("aria-disabled", "true");
  expect(panel()).not.toHaveTextContent("Many trades");
  await userEvent.click(button("One more trade left"));
  expect(panel()).toHaveTextContent("0 trades left");
  await userEvent.click(button("One more trade left"));
  expect(panel()).toHaveTextContent("1 trade left");
  await (await question()).answer({ trades: { best: null, fewer: null, others: [] } });
  expect(panel()).toHaveTextContent("No trade that puts it right adds points.");
  expect(panel()).toHaveTextContent("$40k over: trade somebody back or for less.");
  expect(panel()).not.toHaveTextContent("Hold.");
});

test("a place empty in a team: what there is to spend, and Fill the rest", async () => {
  save(TEAM);
  show();
  await userEvent.click(box("Bell"));
  await userEvent.click(button("Remove"));
  expect(status()).toHaveTextContent("1 place empty, $585k to spend.");
  expect(within(panel()).getByRole("button", { name: "Fill the rest" })).toBeInTheDocument();
});

test("Fill the rest leaves out whoever he isn't trading in", async () => {
  save({ ...TEAM, mine: { slots: Object.fromEntries(Object.entries(MINE.slots).filter(([id]) => id !== "Bell")) },
    bank: 585_000, avoid: ["Hay"] });
  show();
  await userEvent.click(within(panel()).getByRole("button", { name: "Fill the rest" }));
  expect(asked.at(-1)!.ask).toMatchObject({ kind: "solve", limits: { out: ["Hay"] } });
});

test("editing a team with a place empty asks first, and doesn't offer the price of whoever left as money", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  save(TEAM);
  show();
  await userEvent.click(box("Bell"));
  await userEvent.click(button("Remove"));
  await userEvent.click(button("Edit my team"));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(saved()?.bank).toBe(85_000);
});

test("two or more over: one press up is back to none left", async () => {
  save({ ...TEAM, mine: swapped({ Bell: "Hay", Fox: "Gill", Ash: "Ide" }), team: { ...TEAM.team!, allowed: 1 } });
  show();
  expect(panel()).toHaveTextContent("3 trades, 1 allowed");
  await userEvent.click(button("One more trade left"));
  expect(panel()).toHaveTextContent("0 trades left");
});

test("back to my team isn't reported as a trade just made", async () => {
  save({ ...TEAM, mine: swapped({ Bell: "Ide" }) });
  show();
  await userEvent.click(button("Use our squad"));
  await userEvent.click(screen.getAllByRole("button", { name: "Back to my team" })[0]);
  expect(panel()).toBeInTheDocument();
  expect(status()).not.toHaveTextContent("made");
});

test("our squad keeps the team aside: the same button goes back, and changing ours asks first", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  save(TEAM);
  show();
  await userEvent.click(button("Use our squad"));
  no("Start empty");
  no("Start from ours");
  expect(saved()?.aside).toEqual(MINE);
  await userEvent.click(box("Bell"));
  await userEvent.click(button("Remove"));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(boxes()).toContain("Bell");
  expect(saved()?.aside).toEqual(MINE);
  confirm.mockReturnValue(true);
  await userEvent.click(button("Remove"));
  expect(status()).toHaveTextContent("Now this is your squad. Undo brings your team back.");
  await userEvent.click(button("Undo"));
  await userEvent.click(screen.getAllByRole("button", { name: "Back to my team" })[0]);
  expect(panel()).toBeInTheDocument();
});

test("editing the team: asks first once a trade is made; one press doesn't drop a team being filled in", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  save({ ...TEAM, mine: swapped({ Bell: "Ide" }) });
  show();
  await userEvent.click(button("Edit my team"));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(panel()).toBeInTheDocument();
  confirm.mockReturnValue(true);
  await userEvent.click(button("Edit my team"));
  expect(screen.getByLabelText(/Money left/)).toHaveValue("85");
  confirm.mockReturnValue(false);
  await userEvent.click(button("Use our squad"));
  expect(screen.getByRole("region", { name: "Your team" })).toBeInTheDocument();
  expect(boxes()).toContain("Ide");
});

test("a new round on reload: what was traded is the team, with its trades back and the same bank", () => {
  save({ ...TEAM, mine: swapped({ Bell: "Ide" }), team: { round: 7, slots: MINE.slots, bank: 85_000 } });
  show();
  expect(panel()).toHaveTextContent("2 trades left");
  expect(panel()).toHaveTextContent("$85k in the bank");
  expect(boxes()).toContain("Ide");
});

test("somebody no longer priced: the notice points to Edit my team", () => {
  save({ ...TEAM, mine: { slots: { ...swapped({ Bell: "old" }).slots } },
    team: { round: 8, slots: swapped({ Bell: "old" }).slots, bank: 0 }, names: { old: "Old Mate" } });
  show();
  expect(status()).toHaveTextContent(/out of your squad: Old Mate\. Edit my team/);
  expect(button("Edit my team")).toBeInTheDocument();
});

/** Round 8 with Cox on Thursday, Dow on Saturday, Ash on a bye, and the rest in between. */
const game = (start: string, next = "2027-05-15T19:30:00+10:00") =>
  ROUNDS.map((_, i) => ({ opponent: "Footscray", home: true, start: i ? next : start }));
const early = (over: Partial<ClassicSquadBoard> = {}, dow = "2027-05-08T16:35:00+10:00") => {
  const b = board();
  const clubs: Record<string, string> = { Ash: "Sydney", Cox: "Carlton", Dow: "Hawthorn" };
  return board({
    fixtures: { Geelong: game("2027-05-07T19:30:00+10:00"), Carlton: game("2027-05-06T19:30:00+10:00"),
      Hawthorn: game(dow), Sydney: game("").map((f, i) => (i ? f : null)) },
    players: b.players.map((p) => ({ ...p, team: clubs[p.player_id] ?? p.team,
      games: p.player_id === "Ash" ? p.games.map((g, i) => (i ? g : null)) : p.games })), ...over,
  });
};
const advice = () => screen.queryByRole("region", { name: "Loophole" });

test("the loophole: who, which days, what to do once he has scored, and what it adds", () => {
  save(TEAM);
  show(early());
  expect(advice()).toHaveTextContent("LoopholeS. Cox (Thursday) as vice-captain, S. Dow (Saturday) as captain."
    + "If S. Cox scores 100 or more, make S. Ash captain before S. Dow's game: S. Ash isn't playing, so your "
    + "vice-captain's score is doubled instead. If not, leave S. Dow as captain.About +5 points, not in the "
    + "figures above.");
  // Beside the squad, as it comes and goes: over it, the ground would move.
  expect(screen.getByRole("complementary", { name: "The squad's details" })).toContainElement(advice());
  expect(within(advice()!).getByRole("link", { name: "How it works" })).toHaveAttribute("href",
    "/about/fantasy#loophole");
});

test("the status line points to the loophole until it is in use, and on phones to the trades", async () => {
  Element.prototype.scrollIntoView = vi.fn();                  // jsdom has none
  wide = false;
  save(TEAM);
  show(early());
  await userEvent.click(button("See trades"));
  expect(screen.getByRole("heading", { name: "Trades for Round 8" })).toHaveFocus();
  await userEvent.click(button("Loophole this round"));
  expect(screen.getByRole("heading", { name: "Loophole" })).toHaveFocus();
  await userEvent.click(button("Use these"));
  no("Loophole this round");
});

test("two games on the same day: their times too", () => {
  save(TEAM);
  const b = early({}, "2027-05-08T19:35:00+10:00");
  show({ ...b, fixtures: { ...b.fixtures, Carlton: game("2027-05-08T13:20:00+10:00") } });
  expect(advice()).toHaveTextContent("S. Cox (Saturday 1:20 pm) as vice-captain, S. Dow (Saturday 7:35 pm) as captain");
  expect(advice()).toHaveTextContent("Times are Melbourne time.");
});

test("left out of a side that plays before the captain: he has to be made captain before that", () => {
  save(TEAM);
  const b = early({ sheets: ["Sydney"] });
  show({ ...b, fixtures: { ...b.fixtures, Sydney: game("2027-05-07T20:00:00+10:00") },
    players: b.players.map((p) => (p.player_id === "Ash" ? { ...p, games: ROUNDS.map(() => [0, 90]) } : p)) });
  expect(advice()).toHaveTextContent("make S. Ash captain before the Sydney Swans game (Friday): S. Ash isn't playing");
});

test.each([["the visitor's", TEAM], ["ours", {}]])("Use these sets both for %s squad, and Undo takes both back",
  async (whose, state) => {
    save(state);
    show(early());
    expect(box("Cox")).toHaveAccessibleName(/^Sam Cox, captain/);
    await userEvent.click(within(advice()!).getByRole("button", { name: "Use these" }));
    expect(box("Cox")).toHaveAccessibleName(/^Sam Cox, vice-captain/);
    expect(box("Dow")).toHaveAccessibleName(/^Sam Dow, captain/);
    expect(saved()?.captains).toEqual({ 8: { captain: "Dow", vice: "Cox" } });
    expect(saved()?.mine).toEqual(whose === "ours" ? null : MINE);
    expect(advice()).toHaveTextContent("In use");
    expect(screen.getByRole("heading", { name: "Loophole" })).toHaveFocus();
    no("Use these");
    await userEvent.click(button("Undo"));
    expect(saved()?.captains).toEqual({});
    expect(button("Use these")).toBeInTheDocument();
  });

test("no advice for another round, a squad with a place empty, or a round without a bye or a team sheet", async () => {
  save(TEAM);
  const { unmount } = show(early());
  await userEvent.click(button("Next round: Round 9"));
  expect(advice()).toBeNull();
  await userEvent.click(button("Previous round: Round 8"));
  expect(advice()).toBeInTheDocument();
  await userEvent.click(box("Bell"));
  await userEvent.click(button("Remove"));
  expect(advice()).toBeNull();
  unmount();
  save(TEAM);
  show(board({ fixtures: { Geelong: game("2027-05-07T19:30:00+10:00") } }));
  expect(document.body).not.toHaveTextContent(/loophole/i);
});

test("everybody may be playing: says what the loophole needs", () => {
  save(TEAM);
  show(board({ sheets: ["Geelong"], fixtures: { Geelong: game("2027-05-07T19:30:00+10:00") } }));
  expect(advice()).toHaveTextContent(
    "LoopholeNeeds a player who isn't playing this round. Everybody in this squad may be.");
  no("Use these");
});
