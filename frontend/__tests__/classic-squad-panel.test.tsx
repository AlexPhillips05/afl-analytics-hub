import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { SquadPage } from "@/components/classic/squad-page";
import type { ClassicSquadBoard, ClassicSquadPlayer } from "@/lib/api";
import type { Answer, Ask } from "@/lib/classic-squad/messages";
import { emptyState, type SquadState } from "@/lib/classic-squad/state";
import { squadKey } from "@/lib/classic-squad/storage";
import { alternatives } from "@/lib/classic-squad/swaps";
import type { Squad } from "@/lib/classic-squad/types";

const ROUNDS = [1, 2, 3, 4, 5, 6, 7, 8];
const player = (
  id: string, line: string, score: number, over: Partial<ClassicSquadPlayer> = {},
): ClassicSquadPlayer => ({
  player_id: id, name: `Sam ${id}`, team: "Geelong", positions: [line], price: 500_000, avg: score,
  recent: [], gain: 10_000, games: ROUNDS.map(() => [0.9, score]), ...over,
});
const board = (over: Partial<ClassicSquadBoard> = {}): ClassicSquadBoard => ({
  season: 2027, round: -1, as_at: "2027-03-01T00:00:00Z", old: false,
  rules: { cap: 4_000_000, squad: { DEF: 2, MID: 1, RUC: 1, FWD: 1 }, field: { DEF: 1, MID: 1, RUC: 1, FWD: 1 },
    bye_rounds: [], bye_best: 18 },
  rounds: ROUNDS, ahead: 6, magic: 10_000, magic_ahead: ROUNDS.map(() => 10_000), sheets: [],
  fixtures: { Geelong: ROUNDS.map(() => ({ opponent: "Footscray", home: true })) },
  players: [
    player("Ash", "DEF", 90), player("Bell", "DEF", 60), player("Cox", "MID", 110), player("Dow", "RUC", 100),
    player("Eves", "FWD", 80), player("Fox", "MID", 50), player("Gill", "MID", 102),
    player("Hay", "DEF", 88), player("Ide", "DEF", 70, { price: 900_000 }), player("Jory", "DEF", 20),
  ],
  ...over,
});
const OURS: Squad = { slots: { Ash: "DEF", Bell: "DEF", Cox: "MID", Dow: "RUC", Eves: "FWD", Fox: "UTIL" } };
const WITH_HAY: Squad = { slots: { Ash: "DEF", Hay: "DEF", Cox: "MID", Dow: "RUC", Eves: "FWD", Fox: "UTIL" } };

/** Answers the quick questions at once; holds `solve`, `improve` and `arrange` until the test does. */
let asked: { ask: Ask; answer: (a: Answer) => void }[] = [];
let broken = false;
class FakeWorker {
  onmessage: ((e: { data: Answer }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(ask: Ask) {
    const reply = (data: Answer) => this.onmessage?.({ data });
    if (broken) setTimeout(() => this.onerror?.());
    else if (ask.kind === "swaps") {
      setTimeout(() => reply({ swaps: { Bell: { id: "Hay", total: -2, points: -2, money: 0 } } }));
    } else if (ask.kind === "better" && best) setTimeout(() => reply({ squad: ask.squad }));
    else if (ask.kind === "alternatives") {
      setTimeout(() => reply({ alternatives: alternatives(ask.inputs, ask.squad, ask.id, ask.setting, ask.out) }));
    } else if (ask.kind === "arrange" && keep) setTimeout(() => reply({ squad: ask.squad }));
    else asked.push({ ask, answer: (data) => act(() => reply(data)) });
  }
  terminate() { this.onmessage = null; this.onerror = null; }
}
/** "arrange" gives back the places it was sent. */
let keep = true;
/** "better" finds nothing better. */
let best = true;
let wide = true;
const question = async (kind: Ask["kind"]) => {
  await waitFor(() => expect(asked.some((a) => a.ask.kind === kind)).toBe(true), { timeout: 2500 });
  return asked.findLast((a) => a.ask.kind === kind)!;
};
const save = (state: Partial<SquadState>) =>
  localStorage.setItem(squadKey(2027), JSON.stringify({ ...emptyState, ...state }));
const saved = () => JSON.parse(localStorage.getItem(squadKey(2027)) ?? "null") as SquadState | null;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const box = (id: string) => document.querySelector<HTMLElement>(`[data-box="${id}"]`)!;
const boxes = () => Array.from(document.querySelectorAll("[data-box]"), (b) => b.getAttribute("data-box")).sort();
const status = () => document.querySelector("p[role=status]")!;
const show = (b = board(), first: Squad | null = OURS, final = true) =>
  render(<SquadPage board={b} first={first && { squad: first, final }} />);

beforeEach(() => {
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  asked = []; broken = false; keep = true; best = true; wide = true; localStorage.clear();
  vi.unstubAllGlobals();
});

test("opening a player: his numbers, five or fewer others best first; Escape closes and focus goes back", async () => {
  show();
  await userEvent.click(box("Ash"));
  const panel = screen.getByRole("region", { name: "Sam Ash" });
  expect(within(panel).getByRole("heading", { name: "Sam Ash" })).toHaveFocus();
  expect(within(panel).getByLabelText("Sam Ash's average")).toHaveValue("90.0");
  expect(within(panel).getByLabelText(/chance of playing/)).toHaveValue("90");
  const swaps = await within(panel).findAllByRole("button", { name: /^Swap in/ });
  expect(swaps.map((b) => b.getAttribute("aria-label"))).toEqual([
    "Swap in Sam Hay", "Swap in Sam Ide", "Swap in Sam Jory"]);
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("region", { name: "Sam Ash" })).toBeNull();
  expect(box("Ash")).toHaveFocus();
});

test("a swap in makes the squad the visitor's, says so, and our squad comes back", async () => {
  show();
  await userEvent.click(box("Bell"));
  await userEvent.click(await screen.findByRole("button", { name: "Swap in Sam Hay" }));
  expect(boxes()).toContain("Hay");
  expect(box("Hay")).toHaveFocus();
  expect(screen.getByText("Your own squad.")).toBeInTheDocument();
  expect(status()).toHaveTextContent("Now your squad");
  await userEvent.click(box("Ash"));
  expect(screen.queryByRole("button", { name: "Lock" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Rule out" })).toBeNull();
  expect(button("Remove")).toBeInTheDocument();
  await userEvent.click(button("Use our squad"));
  expect(boxes()).toContain("Bell");
});

test("lock, unlock and rule out solve ours again; who was ruled out can be allowed again", async () => {
  show();
  await userEvent.click(box("Bell"));
  await userEvent.click(button("Lock"));
  (await question("solve")).answer({ squad: OURS });
  await waitFor(() => expect(button("Unlock")).toBeInTheDocument());
  await userEvent.click(button("Rule out"));
  await waitFor(() => expect(asked.at(-1)!.ask).toMatchObject({ limits: { locked: [], out: ["Bell"] } }));
  asked.at(-1)!.answer({ squad: WITH_HAY });
  await waitFor(() => expect(boxes()).toContain("Hay"));
  expect(screen.queryByRole("region", { name: "Sam Bell" })).toBeNull();
  await userEvent.click(button("Allow Sam Bell"));
  await waitFor(() => expect(boxes()).toContain("Bell"));
});

test("an edit keeps the other number, a bad one says why and changes nothing, Use ours takes both back", async () => {
  save({ mine: OURS });
  show();
  await userEvent.click(box("Ash"));
  const average = screen.getByLabelText("Sam Ash's average");
  const chance = screen.getByLabelText(/Sam Ash's chance of playing/);
  for (const bad of ["201", "0", "abc", "-5"]) {
    await userEvent.clear(average);
    await userEvent.type(average, `${bad}{Enter}`);
    expect(average).toHaveAccessibleDescription("An average is a number above 0, up to 200.");
    expect(average).toHaveValue(bad);
  }
  expect(saved()?.edits).toEqual({});
  await userEvent.type(average, "{Escape}");
  expect(average).toHaveValue("90.0");
  expect(screen.getByRole("region", { name: "Sam Ash" })).toBeInTheDocument();
  await userEvent.clear(average);
  await userEvent.type(average, "120{Enter}");
  await userEvent.clear(chance);
  await userEvent.type(chance, "50%");
  await userEvent.tab();                                       // leaving the field keeps it too
  expect(saved()?.edits).toEqual({ Ash: { average: 120, chance: 0.5 } });
  await userEvent.clear(chance);
  await userEvent.type(chance, "101{Enter}");
  expect(chance).toHaveAccessibleDescription("A chance of playing is from 0 to 100.");
  expect(saved()?.edits).toEqual({ Ash: { average: 120, chance: 0.5 } });
  await userEvent.type(chance, "{Escape}");
  await userEvent.click(button("Use ours"));
  expect(saved()?.edits).toEqual({});
});

test("looking at a number without changing it isn't an edit", async () => {
  show();
  await userEvent.click(box("Ash"));
  await userEvent.click(screen.getByLabelText("Sam Ash's average"));
  await userEvent.tab();
  expect(button("Undo")).toBeDisabled();
});

test("empty places: add from a list by average, without who doesn't fit or costs too much; then undo", async () => {
  show();
  await userEvent.click(button("Start empty"));
  await userEvent.click(screen.getAllByRole("button", { name: "Add a defender" })[0]);
  const panel = screen.getByRole("region", { name: "Add a defender" });
  const listed = () => within(panel).getAllByRole("button", { name: /^Add Sam/ })
    .map((b) => b.getAttribute("aria-label")!.split(",")[0]);
  expect(listed()).toEqual(["Add Sam Ash", "Add Sam Hay", "Add Sam Ide", "Add Sam Bell", "Add Sam Jory"]);
  await userEvent.type(screen.getByLabelText("Search players"), "hay");
  expect(listed()).toEqual(["Add Sam Hay"]);
  await userEvent.click(within(panel).getByRole("button", { name: /^Add Sam Hay/ }));
  expect(panel).toHaveTextContent("Sam Hay added. Defenders: 1 of 2 picked.");
  await userEvent.clear(screen.getByLabelText("Search players"));
  expect(listed()).not.toContain("Add Sam Hay");
  await userEvent.click(within(panel).getByRole("button", { name: /^Add Sam Ash/ }));
  expect(screen.queryByRole("region", { name: "Add a defender" })).toBeNull();            // the line is full
  expect(box("Ash")).toHaveFocus();
  expect(status()).toHaveTextContent("4 places empty, $3.000m left.");
  for (let i = 0; i < 3; i += 1) await userEvent.click(button("Undo"));
  expect(boxes()).toEqual(Object.keys(OURS.slots).sort());
  expect(button("Undo")).toBeDisabled();
});

test("who can't be paid for isn't listed, with how much is left", async () => {
  save({ mine: { slots: { Ash: "DEF", Cox: "MID", Dow: "RUC", Eves: "FWD", Fox: "UTIL" } } });
  show(board({ rules: { ...board().rules, cap: 3_200_000 } }));
  await userEvent.click(button("Add a defender"));
  const panel = screen.getByRole("region", { name: "Add a defender" });
  expect(panel).toHaveTextContent("$700k left for 1 place; dearer players aren't listed.");
  expect(within(panel).queryByRole("button", { name: /^Add Sam Ide/ })).toBeNull();
});

test("the add list draws 40 at a time", async () => {
  const many = Array.from({ length: 50 }, (_, i) => player(`D${i}`, "DEF", 30 - i / 10));
  show(board({ players: [...board().players, ...many] }));
  await userEvent.click(button("Start empty"));
  await userEvent.click(screen.getAllByRole("button", { name: "Add a defender" })[0]);
  expect(screen.getAllByRole("button", { name: /^Add Sam/ })).toHaveLength(40);
  await userEvent.click(button("Show 15 more of 55"));
  expect(screen.getAllByRole("button", { name: /^Add Sam/ })).toHaveLength(55);
});

test("fill the rest keeps the visitor's players; impossible in words; a change drops the answer", async () => {
  save({ mine: { slots: { Hay: "DEF" } } });
  show();
  await userEvent.click(button("Fill the rest"));
  const first = await question("solve");
  expect(first.ask).toMatchObject({ limits: { locked: ["Hay"] } });
  first.answer({ impossible: { kind: "cap", short: 239_600 } });
  await waitFor(() => expect(status()).toHaveTextContent(
    "No squad fits your players: $240k short, even with the cheapest players in the other places."));
  expect(boxes()).toEqual(["Hay"]);
  await userEvent.click(button("Fill the rest"));
  await waitFor(() => expect(asked.filter((a) => a.ask.kind === "solve")).toHaveLength(2));
  await userEvent.click(box("Hay"));
  await userEvent.click(button("Remove"));
  asked.at(-1)!.answer({ squad: WITH_HAY });
  expect(boxes()).toEqual([]);
  await userEvent.click(button("Undo"));
  await userEvent.click(button("Fill the rest"));
  await waitFor(() => expect(asked.filter((a) => a.ask.kind === "solve")).toHaveLength(3));
  asked.at(-1)!.answer({ squad: WITH_HAY });
  await waitFor(() => expect(boxes()).toEqual(Object.keys(WITH_HAY.slots).sort()));
  await userEvent.click(button("Undo"));
  expect(boxes()).toEqual(["Hay"]);
});

test("locks no squad fits say why, and can be taken back though they aren't in the squad shown", async () => {
  save({ locked: ["Dow", "Gill"] });
  show();
  (await question("solve")).answer({ impossible: { kind: "line", line: "RUC", locked: 5, places: 3 } });
  await waitFor(() => expect(status()).toHaveTextContent(
    "No squad fits your locks: 5 rucks, and only 4 fit (3 and the utility)."));
  // The last squad isn't left dimmed and busy, and can still be changed by hand.
  expect(screen.getByRole("group", { name: "The squad" })).toHaveAttribute("aria-busy", "false");
  await userEvent.click(box("Bell"));
  expect(await screen.findByRole("button", { name: "Swap in Sam Hay" })).toBeInTheDocument();
  await userEvent.click(button("Unlock Sam Gill"));
  await waitFor(() => expect(asked.at(-1)!.ask).toMatchObject({ limits: { locked: ["Dow"] } }));
});

test("improve looks by itself once the squad is still, and applies a change", async () => {
  save({ mine: OURS });
  show();
  const { answer } = await question("improve");
  answer({ changes: [{ out: ["Bell"], in: ["Hay"], squad: WITH_HAY, total: 4, points: 4 }] });
  const improve = screen.getByRole("region", { name: "Improve this squad" });
  await waitFor(() => expect(improve).toHaveTextContent(/1 change: \d+ more points a round/));
  expect(improve).toHaveTextContent("In: Sam HayOut: Sam Bell");
  await userEvent.click(button("Apply 1 change"));
  expect(boxes()).toContain("Hay");
});

test("nothing worth changing, and how little separates good squads, whatever the status says", async () => {
  save({ mine: OURS });
  show();
  const gaps = () => screen.getByText(/the gaps between them are smaller than the error in our projections/);
  expect(gaps()).toBeInTheDocument();
  (await question("improve")).answer({ changes: [] });
  await waitFor(() => expect(screen.getByText("Nothing worth changing.")).toBeInTheDocument());
  await userEvent.click(button("Build value"));
  expect(gaps()).toBeInTheDocument();
  await userEvent.click(button("Use our squad"));
  expect(status()).toHaveTextContent("Working out");
  expect(gaps()).toBeInTheDocument();
});

test("a setting doesn't wait for improve: its worker is ended and the answer never used", async () => {
  save({ mine: OURS, setting: "build" });
  show();
  const old = await question("improve");
  await userEvent.click(button("Use our squad"));
  await waitFor(() => expect(asked.at(-1)!.ask.kind).toBe("solve"));
  old.answer({ changes: [] });
  expect(screen.queryByText("Nothing worth changing.")).toBeNull();
});

test("on a small screen: a dialog, focus back to his box, and improve only when asked", async () => {
  wide = false;
  save({ mine: OURS });
  show();
  await userEvent.click(box("Ash"));
  const sheet = screen.getByRole("dialog", { name: "Sam Ash" });
  await userEvent.click(within(sheet).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(box("Ash")).toHaveFocus();
  await userEvent.click(box("Ash"));
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));       // Escape, in a browser
  expect(screen.queryByRole("dialog")).toBeNull();
  await new Promise((r) => setTimeout(r, 1200));
  expect(asked).toHaveLength(0);
  await userEvent.click(button("Look for changes"));
  expect((await question("improve")).ask.kind).toBe("improve");
});

test("without a solver: swaps, edits and adding still work, and it says suggestions aren't available", async () => {
  broken = true;
  show();
  await waitFor(() => expect(status()).toHaveTextContent("Suggestions aren't available right now."));
  await userEvent.click(box("Bell"));
  await userEvent.click(await screen.findByRole("button", { name: "Swap in Sam Hay" }));
  expect(boxes()).toContain("Hay");
  await userEvent.click(box("Ash"));
  await userEvent.click(button("Remove"));
  await userEvent.click(button("Add a defender"));
  await userEvent.click(button(/^Add Sam Ash/));
  expect(boxes()).toContain("Ash");
  expect(await screen.findByText(/Suggestions aren't available right now\.$/, {}, { timeout: 3000 }))
    .toBeInTheDocument();
});

test("the visitor's full squad is put in its best places, which isn't a step for Undo", async () => {
  keep = false;
  save({ mine: { slots: { ...OURS.slots, Cox: "UTIL", Fox: "MID" } } });
  show();
  (await question("arrange")).answer({ squad: OURS });
  const utility = screen.getByRole("region", { name: "Utility" });
  await waitFor(() => expect(within(utility).getByRole("button", { name: /^Sam Fox/ })).toBeInTheDocument());
  expect(button("Undo")).toBeDisabled();
});

// Task 5 review
test("start empty while ours is being solved drops that solve", async () => {
  show();
  await userEvent.click(button("Build value"));
  const old = await question("solve");
  await userEvent.click(button("Start empty"));
  old.answer({ squad: WITH_HAY });                             // its worker was ended, so nobody hears this
  await userEvent.click(button("Undo"));
  await waitFor(() => expect(asked.filter((a) => a.ask.kind === "solve")).toHaveLength(2));
  expect(boxes()).toContain("Bell");
});

test("an unreadable saved squad is said once, and a change's report comes first", async () => {
  localStorage.setItem(squadKey(2027), "{");
  show();
  expect(status()).toHaveTextContent("Your saved squad couldn't be read");
  await userEvent.click(button("Build value"));
  (await question("solve")).answer({ squad: WITH_HAY });
  await waitFor(() => expect(status()).toHaveTextContent(/^Build value: .* 1 in, 1 out\.$/));
  await userEvent.click(button("Start empty"));
  await userEvent.click(button("Use our squad"));
  expect(status()).not.toHaveTextContent("couldn't be read");
});

test("a browser that doesn't save: the report still shows, and the warning stays beside the squad", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  show();
  await userEvent.click(button("Build value"));
  (await question("solve")).answer({ squad: WITH_HAY });
  await waitFor(() => expect(status()).toHaveTextContent(/^Build value: /));
  expect(screen.getByRole("complementary")).toHaveTextContent("This browser isn't saving");
  vi.restoreAllMocks();
});

test("anywhere in a list row opens the player, once", async () => {
  show();
  await userEvent.click(button("List"));
  const row = screen.getByRole("row", { name: /Sam Cox/ });
  await userEvent.click(within(row).getByText("110.0"));
  expect(screen.getByRole("region", { name: "Sam Cox" })).toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  await userEvent.click(within(row).getByRole("button"));
  expect(screen.getByRole("region", { name: "Sam Cox" })).toBeInTheDocument();
});

test("a remembered list: the ground the page arrives with is held back, never shown", async () => {
  const { renderToString } = await import("react-dom/server");
  const html = renderToString(<SquadPage board={board()} first={{ squad: OURS, final: true }} />);
  expect(html).toMatch(/aria-label="The squad"[^>]*data-view-hold/);
  localStorage.setItem("btp-classic-view", "list");
  show();
  expect(screen.getByRole("table")).toBeInTheDocument();
  expect(document.querySelector("[data-view-hold]")).toBeNull();
});

// Our squad, and building around a player
const later = async () => { await new Promise((r) => setTimeout(r, 30)); };

test("improve isn't run on our squad: nothing worth changing, and the close calls", async () => {
  show();
  const improve = screen.getByRole("region", { name: "Improve this squad" });
  await waitFor(() => expect(improve).toHaveTextContent("Nothing worth changing. 1 of the 6 are toss-ups"));
  await new Promise((r) => setTimeout(r, 1200));
  expect(asked).toHaveLength(0);
});

test("a better squad found afterwards takes over by itself only if nobody has touched anything", async () => {
  best = false;
  show();
  await userEvent.click(button("Build value"));
  (await question("solve")).answer({ squad: OURS });
  (await question("better")).answer({ squad: WITH_HAY });
  await waitFor(() => expect(boxes()).toContain("Hay"));
  expect(status()).toHaveTextContent(/^Build value: .* 1 in, 1 out\.$/);
  await userEvent.click(button("Fast start"));
  await waitFor(() => expect(asked.at(-1)!.ask.kind).toBe("solve"));
  asked.at(-1)!.answer({ squad: OURS });
  await waitFor(() => expect(asked.at(-1)!.ask.kind).toBe("better"));
  await userEvent.click(box("Ash"));
  asked.at(-1)!.answer({ squad: WITH_HAY });
  const improve = screen.getByRole("region", { name: "Improve this squad" });
  await waitFor(() => expect(improve).toHaveTextContent("We have since found a better squad"));
  expect(boxes()).toContain("Bell");
  expect(improve).not.toHaveTextContent("Nothing worth changing");
  await userEvent.click(button("Show it"));
  expect(boxes()).toContain("Hay");
  expect(screen.getByText("Our suggested 30.")).toBeInTheDocument();
  expect(improve).toHaveTextContent("Nothing worth changing");
});

test("looking for something better stops when the squad becomes the visitor's", async () => {
  best = false;
  show();
  await userEvent.click(button("Build value"));
  (await question("solve")).answer({ squad: OURS });
  const old = await question("better");
  await userEvent.click(button("Start empty"));
  old.answer({ squad: WITH_HAY });
  await later();
  expect(boxes()).toEqual([]);
});

test("build around a player: anyone priced but those in the squad; he is locked and the cost is said", async () => {
  show();
  const panel = screen.getByRole("region", { name: "Build around a player" });
  const listed = () => within(panel).getAllByRole("button", { name: /^Build around Sam/ })
    .map((b) => b.getAttribute("aria-label")!.split(",")[0].replace("Build around Sam ", ""));
  expect(listed()).toEqual(["Gill", "Hay", "Ide", "Jory"]);                // Ide costs $900k: the price is no bar
  await userEvent.type(within(panel).getByLabelText("Search players"), "hay");
  expect(listed()).toEqual(["Hay"]);
  await userEvent.click(within(panel).getByRole("button", { name: /^Build around Sam Hay/ }));
  expect(listed()).toEqual(["Gill", "Ide", "Jory"]);                       // the search is cleared, and he is locked
  const { ask, answer } = await question("solve");
  expect(ask).toMatchObject({ limits: { locked: ["Hay"] } });
  answer({ squad: WITH_HAY });
  await waitFor(() => expect(status()).toHaveTextContent(/^With S\. Hay: \d+ more points a round\. Out: S\. Bell\.$/));
  expect(button("Unlock Sam Hay")).toBeInTheDocument();
  await userEvent.click(button("Undo"));
  expect(boxes()).toContain("Bell");
  expect(button("Undo")).toBeDisabled();
});

test("building around someone who can't fit: the usual words, and the title doesn't claim the last squad", async () => {
  show();
  await userEvent.click(button(/^Build around Sam Ide/));
  (await question("solve")).answer({ impossible: { kind: "cap", short: 240_000 } });
  await waitFor(() => expect(status()).toHaveTextContent("No squad fits your locks: $240k short"));
  expect(screen.queryByText("Our suggested 30.")).toBeNull();
  expect(screen.getByText("The last squad that fitted.")).toBeInTheDocument();
  await userEvent.click(button("Unlock Sam Ide"));
  await waitFor(() => expect(screen.getByText("Our suggested 30.")).toBeInTheDocument());
});

test("on a small screen it opens from a button as a sheet, closes on a choice, and isn't there on their own squad",
  async () => {
    wide = false;
    show();
    // One beside the title on phones and one with the controls on tablets: styles show one of them.
    const build = () => screen.getAllByRole("button", { name: "Build around a player" })[0];
    await userEvent.click(build());
    const sheet = screen.getByRole("dialog", { name: "Build around a player" });
    await userEvent.click(within(sheet).getByRole("button", { name: /^Build around Sam Hay/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(build()).toHaveFocus();
    expect((await question("solve")).ask).toMatchObject({ limits: { locked: ["Hay"] } });
    await userEvent.click(button("Start empty"));
    expect(screen.queryByRole("button", { name: "Build around a player" })).toBeNull();
  });

test("nobody is close until the squad is full", async () => {
  show();
  await waitFor(() => expect(box("Bell")).toHaveAccessibleName(/toss-up/));
  await userEvent.click(box("Ash"));
  await userEvent.click(button("Remove"));
  await later();
  expect(box("Bell")).not.toHaveAccessibleName(/toss-up/);
  await userEvent.click(box("Bell"));
  const panel = screen.getByRole("region", { name: "Sam Bell" });
  expect(await within(panel).findByRole("button", { name: "Swap in Sam Hay" })).toBeInTheDocument();
  expect(panel).not.toHaveTextContent(/Toss-up|Clear/);
  await userEvent.click(button("List"));
  const table = within(screen.getByRole("table", { name: /^The squad by line/ }));   // the key has its own
  expect(table.queryByText("Toss-up")).toBeNull();
  expect(table.queryByText("Clear")).toBeNull();
});

// Task 6 review
const improveBlock = () => screen.getByRole("region", { name: "Improve this squad" });
const ONE: Answer = { changes: [{ out: ["Bell"], in: ["Hay"], squad: WITH_HAY, total: 4, points: 4 }] };

test("over the cap: cheaper players are offered, and nobody without a swap is called close or clear", async () => {
  save({ mine: OURS });
  show(board({ rules: { ...board().rules, cap: 2_800_000 } }));
  expect(improveBlock()).toHaveTextContent("Your squad is $200k over the cap.");
  await waitFor(() => expect(box("Bell")).toHaveAccessibleName(/toss-up/));
  await userEvent.click(box("Bell"));
  expect(await screen.findByRole("button", { name: "Swap in Sam Hay" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Swap in Sam Ide" })).toBeNull();                 // dearer than he is
  await userEvent.click(box("Dow"));                           // the worker gave no swap for him
  expect(screen.getByRole("region", { name: "Sam Dow" })).not.toHaveTextContent(/Toss-up|Clear/);
  await userEvent.click(button("List"));
  const table = within(screen.getByRole("table", { name: /^The squad by line/ }));
  expect(table.getAllByText("Toss-up")).toHaveLength(1);
  expect(table.queryByText("Clear")).toBeNull();
});

test("focus goes to the block's heading when the pressed button goes: Apply, Look for changes, Try again", async () => {
  wide = false;
  save({ mine: OURS });
  show();
  const heading = screen.getByRole("heading", { name: "Improve this squad" });
  await userEvent.click(button("Look for changes"));
  await waitFor(() => expect(heading).toHaveFocus());
  (await question("improve")).answer({ failed: "timeout" });
  await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await waitFor(() => expect(heading).toHaveFocus());
  asked.at(-1)!.answer(ONE);
  await userEvent.click(await screen.findByRole("button", { name: "Apply 1 change" }));
  await waitFor(() => expect(heading).toHaveFocus());
});

test("focus after Fill the rest, a chip and choosing who to build around", async () => {
  save({ mine: { slots: { Hay: "DEF" } }, edits: { Ash: { average: 95 }, Cox: { average: 99 } } });
  show();
  await userEvent.click(button("Fill the rest"));
  (await question("solve")).answer({ squad: WITH_HAY });
  await waitFor(() => expect(screen.getByRole("heading", { name: "Improve this squad" })).toHaveFocus());
  await userEvent.click(button("Use our numbers for Sam Ash"));
  await waitFor(() => expect(screen.getByRole("region", { name: "What you asked for" })).toHaveFocus());
  await userEvent.click(button("Use our numbers for Sam Cox"));                                 // the last of them
  await waitFor(() => expect(screen.getByRole("group", { name: "The squad" })).toHaveFocus());
  await userEvent.click(button("Use our squad"));
  await userEvent.click(button(/^Build around Sam Jory/));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Build around a player" })).toHaveFocus());
});

test("focus after a button that is then disabled: Rule out, and the last Undo", async () => {
  show();
  await userEvent.click(box("Ash"));
  await userEvent.click(button("Rule out"));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Sam Ash" })).toHaveFocus());
  await userEvent.click(button("Undo"));
  await waitFor(() => expect(screen.getByRole("group", { name: "The squad" })).toHaveFocus());
});

test("focus after the status line's own buttons", async () => {
  wide = false;
  save({ mine: { slots: { Hay: "DEF" } } });
  show();
  await userEvent.click(screen.getAllByRole("button", { name: "Fill the rest" })[0]);
  await waitFor(() => expect(screen.getByRole("group", { name: "The squad" })).toHaveFocus());
});

test("nobody left at a position: says so, without blaming locks there are none of", async () => {
  save({ out: ["Dow"] });
  show();
  (await question("solve")).answer({ impossible: { kind: "few", line: "RUC", left: 0, places: 1 } });
  await waitFor(() => expect(status()).toHaveTextContent("No squad fits: no rucks are left to pick, and 1 is needed."));
  expect(screen.queryByRole("button", { name: "See locks" })).toBeNull();
  expect(button("See who's out")).toBeInTheDocument();
});

test("suggestions are announced in a few words, and only when asked for", async () => {
  save({ mine: OURS });
  const { unmount } = show();
  const said = () => within(improveBlock()).getByRole("status");
  (await question("improve")).answer(ONE);
  await screen.findByRole("button", { name: "Apply 1 change" });
  expect(said()).toBeEmptyDOMElement();
  expect(improveBlock().querySelector("[aria-live]")).toBeNull();
  unmount();
  asked = []; wide = false;
  show();
  await userEvent.click(button("Look for changes"));
  (await question("improve")).answer(ONE);
  await waitFor(() => expect(said()).toHaveTextContent(/^1 suggestion found\.$/));
});

test("an added player is announced once: by the status line, or by the sheet over it", async () => {
  const { unmount } = show();
  const open = async () => {
    await userEvent.click(button("Start empty"));
    await userEvent.click(screen.getAllByRole("button", { name: "Add a defender" })[0]);
  };
  await open();
  expect(within(screen.getByRole("region", { name: "Add a defender" })).queryByRole("status")).toBeNull();
  unmount();
  localStorage.clear(); wide = false;
  show();
  await open();
  expect(within(screen.getByRole("dialog")).getByRole("status")).toHaveTextContent("Defenders: 0 of 2 picked.");
});

test("each number keeps its own error, and the same number written another way isn't an edit", async () => {
  show();
  await userEvent.click(box("Ash"));
  const average = screen.getByLabelText("Sam Ash's average");
  const chance = screen.getByLabelText(/Sam Ash's chance of playing/);
  const type = async (field: HTMLElement, text: string) => {
    await userEvent.clear(field);
    await userEvent.type(field, `${text}{Enter}`);
  };
  await type(average, "90");
  await type(chance, "90.0%");
  expect(button("Undo")).toBeDisabled();
  await type(average, "300");
  await type(chance, "150");
  expect(average).toHaveAccessibleDescription(/^An average is/);
  expect(chance).toHaveAccessibleDescription(/^A chance of playing is/);
  await type(chance, "80");
  expect(average).toBeInvalid();
  expect(chance).toBeValid();
});

test("another player opened: his heading is scrolled into view", async () => {
  show();
  await userEvent.click(box("Ash"));
  const aside = screen.getByRole("complementary");
  aside.scrollTop = 300;
  await userEvent.click(box("Bell"));
  expect(aside.scrollTop).toBe(0);
});

test("while our squad is being solved the block says so, with nothing to press", async () => {
  wide = false;
  show();
  await userEvent.click(button("Build value"));
  expect(improveBlock()).toHaveTextContent("Working out our best squad…");
  expect(screen.queryByRole("button", { name: "Look for changes" })).toBeNull();
});

test("who could replace a player doesn't wait for Fill the rest", async () => {
  save({ mine: { slots: { Bell: "DEF" } } });
  show();
  await userEvent.click(button("Fill the rest"));
  await question("solve");
  await userEvent.click(box("Bell"));
  expect(await screen.findByRole("button", { name: "Swap in Sam Hay" })).toBeInTheDocument();
});

test("an old report doesn't come back: after their own squad, or before a new lock is solved", async () => {
  show();
  await userEvent.click(button("Build value"));
  (await question("solve")).answer({ squad: WITH_HAY });
  await waitFor(() => expect(screen.getByText("What changed")).toBeInTheDocument());
  await userEvent.click(button("Start empty"));
  await userEvent.click(button("Use our squad"));
  expect(boxes()).toContain("Hay");
  expect(screen.queryByText("What changed")).toBeNull();
  expect(status()).toBeEmptyDOMElement();
  await userEvent.click(box("Ash"));
  await userEvent.click(button("Lock"));
  await waitFor(() => expect(asked.at(-1)!.ask).toMatchObject({ kind: "solve", limits: { locked: ["Ash"] } }));
  asked.at(-1)!.answer({ squad: WITH_HAY });
  await waitFor(() => expect(status()).toHaveTextContent("The same 30 players."));
  expect(screen.queryByText("What changed")).toBeNull();
});

test("our squad, the check out of time: it says so, and trying again takes longer over it", async () => {
  best = false;
  show();
  await userEvent.click(button("Build value"));
  (await question("solve")).answer({ squad: OURS });
  (await question("better")).answer({ squad: OURS, cut: true });
  await waitFor(() => expect(improveBlock()).toHaveTextContent("We ran out of time looking for a better squad"));
  expect(improveBlock()).not.toHaveTextContent("Nothing worth changing");
  const before = asked.length;
  await userEvent.click(within(improveBlock()).getByRole("button", { name: "Try again" }));
  expect(improveBlock()).toHaveTextContent("Checking that no other squad is better");
  await waitFor(() => expect(asked).toHaveLength(before + 1));
  expect(asked.at(-1)!.ask).toMatchObject({ kind: "better", limits: { budget: 60 } });
  asked.at(-1)!.answer({ squad: OURS });
  await waitFor(() => expect(improveBlock()).toHaveTextContent("Nothing worth changing"));
});

test("a better squad from a check out of time is shown, and still isn't called the best", async () => {
  best = false;
  show();
  await userEvent.click(button("Build value"));
  (await question("solve")).answer({ squad: OURS });
  (await question("better")).answer({ squad: WITH_HAY, cut: true });
  await waitFor(() => expect(boxes()).toContain("Hay"));
  expect(improveBlock()).toHaveTextContent("We ran out of time looking for a better squad");
  await userEvent.click(button("Fast start"));
  await waitFor(() => expect(asked.at(-1)!.ask.kind).toBe("solve"));
  asked.at(-1)!.answer({ squad: OURS });
  await waitFor(() => expect(asked.at(-1)!.ask.kind).toBe("better"));
  await userEvent.click(box("Ash"));
  asked.at(-1)!.answer({ squad: WITH_HAY, cut: true });
  await userEvent.click(await screen.findByRole("button", { name: "Show it" }));
  expect(boxes()).toContain("Hay");
  expect(improveBlock()).toHaveTextContent("We ran out of time looking for a better squad");
});

test("the visitor's squad, out of time: it says so, and trying again takes longer over it", async () => {
  save({ mine: OURS });
  show();
  (await question("improve")).answer({ failed: "timeout" });
  await waitFor(() => expect(improveBlock()).toHaveTextContent("We ran out of time looking for changes"));
  await userEvent.click(within(improveBlock()).getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(asked.at(-1)!.ask).toMatchObject({ kind: "improve", limits: { budget: 60 } }));
  asked.at(-1)!.answer({ failed: "load" });
  await waitFor(() => expect(improveBlock()).toHaveTextContent("Suggestions aren't available right now."));
});

test("the visitor's squad, changes found before time ran out: listed, and it says there may be better", async () => {
  save({ mine: OURS });
  show();
  (await question("improve")).answer({ ...ONE, cut: true } as Answer);
  await waitFor(() => expect(improveBlock()).toHaveTextContent(
    /1 change: .*We ran out of time before looking at every/));
  await userEvent.click(within(improveBlock()).getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(asked.at(-1)!.ask).toMatchObject({ kind: "improve", limits: { budget: 60 } }));
  asked.at(-1)!.answer(ONE);
  await waitFor(() => expect(improveBlock()).toHaveTextContent("1 change:"));
  expect(improveBlock()).not.toHaveTextContent("ran out of time");
});

test("a first squad the server hadn't finished checking is checked here", async () => {
  best = false;
  show(board(), OURS, false);
  const { ask, answer } = await question("better");
  expect(ask).toMatchObject({ squad: OURS });
  expect(improveBlock()).not.toHaveTextContent("Nothing worth changing");
  answer({ squad: OURS });
  await waitFor(() => expect(improveBlock()).toHaveTextContent("Nothing worth changing"));
});

test("no squad fits: nothing to improve, and what was locked comes straight after the top block", async () => {
  save({ locked: ["Dow", "Gill"] });
  show();
  (await question("solve")).answer({ impossible: { kind: "line", line: "RUC", locked: 5, places: 3 } });
  await waitFor(() => expect(status()).toHaveTextContent("No squad fits your locks"));
  expect(screen.queryByRole("region", { name: "Improve this squad" })).toBeNull();
  const blocks = within(screen.getByRole("complementary")).getAllByRole("region")
    .map((b) => b.getAttribute("aria-label"));
  expect(blocks).toEqual(["Build around a player", "What you asked for"]);
});

test("the figures are dimmed with the squad while the next is worked out", async () => {
  show();
  const figure = () => screen.getByText("Team value").parentElement!;
  expect(figure()).not.toHaveClass("opacity-50");
  await userEvent.click(button("Fast start"));
  expect(figure()).toHaveClass("opacity-50");
  (await question("solve")).answer({ squad: WITH_HAY });
  await waitFor(() => expect(figure()).not.toHaveClass("opacity-50"));
});

test("a phone's empty status line says what to do; the key and the next games say what the figures are", async () => {
  show();
  expect(screen.getByText("Tap a player to lock him, swap him or change his numbers.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "How it works" })).toHaveAttribute("href", "/about/fantasy#classic-squad");
  const key = () => screen.getByRole("list", { name: "Key" });
  for (const text of ["Points in Round 1, if he plays", "Toss-up: a swap costs under 5 points a round",
    "Projected price change", "Vice-captain", "Emergency"]) expect(key()).toHaveTextContent(text);
  await userEvent.click(box("Ash"));
  expect(screen.getByText("Points if he plays, his chance of playing")).not.toHaveClass("sr-only");
  await userEvent.click(button("List"));
  expect(key()).toHaveTextContent(/Points in Round 1, if he plays/);
});

const round = () => screen.getByRole("group", { name: "Round on show" });

test("stepping through the rounds changes the opponent, the scores and the round's points, and stops at each end",
  async () => {
    const games: ClassicSquadPlayer["games"] = ROUNDS.map((r) => [0.9, r === 2 ? 130 : 90]);
    show(board({
      players: board().players.map((p) => (p.player_id === "Ash" ? { ...p, games } : p)),
      fixtures: { Geelong: ROUNDS.map((r) => ({ opponent: r === 2 ? "Adelaide" : "Footscray", home: r !== 2 })) },
    }));
    expect(round()).toHaveTextContent(/Round 1 \d+ proj points Season so far: 0 points/);
    const first = round().textContent;
    expect(box("Ash")).toHaveAccessibleName(/at home to Western Bulldogs, 90 points projected in Round 1/);
    const back = button("Previous round");
    expect(back).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(back);
    expect(round()).toHaveTextContent("Round 1");
    await userEvent.click(button("Next round: Round 2"));
    expect(box("Ash")).toHaveAccessibleName(/away to Adelaide Crows, 130 points projected in Round 2/);
    expect(round()).toHaveTextContent("Round 2");
    expect(round().textContent).not.toBe(first);
    expect(screen.getByRole("list", { name: "Key" })).toHaveTextContent("Points in Round 2, if he plays");
    await userEvent.click(box("Ash"));
    const next = within(screen.getByRole("region", { name: "Sam Ash" })).getAllByRole("columnheader");
    expect(next).toHaveLength(6);
    expect(next[0]).toHaveTextContent("Round R2@ ADE");
    for (let r = 3; r <= 8; r += 1) await userEvent.click(button(`Next round: Round ${r}`));
    expect(button("Next round")).toHaveAttribute("aria-disabled", "true");
  });

test("captain and vice-captain are chosen by round, saved and undone, and ours come back", async () => {
  show();
  expect(box("Cox")).toHaveAccessibleName(/, captain,/);
  await userEvent.click(box("Ash"));
  expect(button("Captain")).toHaveAttribute("aria-pressed", "false");
  await userEvent.click(button("Captain"));
  expect(box("Ash")).toHaveAccessibleName(/, captain,/);
  expect(box("Cox")).toHaveAccessibleName(/vice-captain/);
  expect(button("Captain")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("Our suggested 30.")).toBeInTheDocument();             // still our squad
  expect(asked.filter((a) => a.ask.kind === "solve")).toHaveLength(0);
  await waitFor(() => expect(saved()?.captains).toEqual({ 1: { captain: "Ash" } }));
  await userEvent.click(button("Next round: Round 2"));
  expect(box("Cox")).toHaveAccessibleName(/, captain,/);                          // Round 2's is ours
  await userEvent.click(button("Previous round: Round 1"));
  await userEvent.click(button("Vice"));
  expect(box("Ash")).toHaveAccessibleName(/vice-captain/);
  await userEvent.click(button("Undo"));
  expect(box("Ash")).toHaveAccessibleName(/, captain,/);
  await userEvent.click(within(screen.getByRole("region", { name: "Sam Ash" })).getByRole("button", { name: "Use ours" }));
  expect(box("Cox")).toHaveAccessibleName(/, captain,/);
});

test("an interchange player is made a line's emergency, kept, and given back", async () => {
  show(board({ players: board().players.map((p) => (p.player_id === "Fox" ? { ...p, positions: ["DEF", "MID"] } : p)) }));
  const marked = () => (boxes() as string[]).filter((id) => /, emergency/.test(box(id).getAttribute("aria-label")!));
  expect(marked()).toEqual(["Bell", "Fox"]);                           // for DEF, and the utility for MID
  await userEvent.click(box("Ash"));
  expect(screen.queryByRole("button", { name: /^Emergency/ })).toBeNull();       // on field
  await userEvent.click(box("Fox"));
  expect(button("Emergency, MID")).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(button("Emergency, DEF"));
  expect(marked()).toEqual(["Fox"]);
  expect(button("Emergency, MID")).toHaveAttribute("aria-pressed", "false");
  await waitFor(() => expect(saved()?.emergencies).toEqual({ 1: { DEF: "Fox" } }));
  await userEvent.click(button("Emergency, DEF"));
  expect(marked()).toEqual(["Bell", "Fox"]);
});

test("who can't play that round can't be captain", async () => {
  const off = ROUNDS.map((r): [number, number] | null => (r === 1 ? null : [0.9, 90]));
  show(board({ players: board().players.map((p) => (p.player_id === "Ash" ? { ...p, games: off } : p)) }));
  await userEvent.click(box("Ash"));
  expect(button("Captain")).toBeDisabled();
  await userEvent.click(button("Next round: Round 2"));
  expect(button("Captain")).toBeEnabled();
});

test("while it works, the squad says so and counts the seconds", async () => {
  const working = () => document.querySelector("[data-working]");
  show();
  expect(working()).toBeNull();
  await userEvent.click(button("Fast start"));
  expect(working()).toHaveTextContent("Working out the best squad");
  expect(working()).not.toHaveTextContent(/\d s/);
  await waitFor(() => expect(working()).toHaveTextContent(/[34] s.*Older phones can take up to 20 seconds/),
    { timeout: 4500 });
  (await question("solve")).answer({ squad: OURS });
  await waitFor(() => expect(working()).toBeNull());
});

const figure = (id: string) => box(id).querySelector("[data-stat]")?.textContent ?? null;
const picker = () => screen.getByRole("combobox", { name: "Stats" });

test("the stat on each player: who owns him until the visitor picks another, which is kept", async () => {
  const b = board({ avg_season: 2026, players: board().players.map((p) => (p.player_id === "Ash" ? {
    ...p, owned: 41.6, season_avg: 84.26, breakeven: -3.4, games: ROUNDS.map((): [number, number] => [0.4, 90]),
  } : p)) });
  const { unmount } = show(b);
  expect(picker()).toHaveValue("owned");
  expect([figure("Ash"), figure("Cox")]).toEqual(["42%", null]);
  expect(box("Ash")).toHaveAccessibleName(/, Owned by 42%/);
  expect(within(picker()).getAllByRole("option").map((o) => o.textContent)).toEqual(
    ["Ownership", "Chance of playing", "Projected average", "2026 average", "Breakeven", "Points per $100k", "Next bye"]);
  await userEvent.selectOptions(picker(), "Chance of playing");
  expect([figure("Ash"), figure("Cox")]).toEqual(["40%", "90%"]);
  await userEvent.selectOptions(picker(), "2026 average");
  expect([figure("Ash"), figure("Cox")]).toEqual(["84.3", null]);
  expect(box("Ash")).toHaveAccessibleName(/, 2026 average 84\.3/);
  await userEvent.selectOptions(picker(), "Breakeven");
  expect(figure("Ash")).toBe("−3");
  await userEvent.selectOptions(picker(), "Points per $100k");
  expect(figure("Ash")).toBe("18.0");
  await userEvent.click(box("Ash"));
  expect(screen.getByRole("region", { name: "Sam Ash" })).toHaveTextContent("Owned by 42%");
  await userEvent.click(box("Cox"));
  expect(screen.getByRole("region", { name: "Sam Cox" })).not.toHaveTextContent("Owned");
  unmount();
  show(b);
  expect(picker()).toHaveValue("value");
  await userEvent.click(button("List"));
  expect(screen.queryByRole("combobox", { name: "Stats" })).toBeNull();
});

test("the price change: projected after the round on show, or the real one once prices have moved", async () => {
  const gains = [5_000, 12_000, null, null, null, null];
  const before = board({ players: board().players.map((p) => ({ ...p, gains })) });
  const { unmount } = show(before);
  const change = (id: string) => box(id).querySelector("[data-change]")?.textContent ?? null;
  expect(button("Last round")).toBeDisabled();
  expect(change("Ash")).toContain("$5k");
  expect(box("Ash")).toHaveAccessibleName(/\$500k, up \$5k by the end of Round 1/);
  await userEvent.click(button("Next round: Round 2"));
  expect(button("After R2")).toHaveAttribute("aria-pressed", "true");
  expect(change("Ash")).toContain("$12k");
  await userEvent.click(button("Next round: Round 3"));
  expect(change("Ash")).toBeNull();
  unmount();
  show({ ...before, players: before.players.map((p) => ({ ...p, last_change: -8_000, recent: [70, 80, 99, 20] })) });
  await userEvent.click(button("Last round"));
  expect(box("Ash")).toHaveAccessibleName(/\$500k, down \$8k last round/);
  expect(screen.getByRole("list", { name: "Key" })).toHaveTextContent("Price change after the last round");
  await userEvent.selectOptions(picker(), "Last score");
  expect(figure("Ash")).toBe("70");
  await userEvent.selectOptions(picker(), "Last 3 average");
  expect(figure("Ash")).toBe("83.0");
  expect(JSON.parse(localStorage.getItem("btp-classic-show")!)).toEqual({ stat: "last3", price: "last" });
});

test("a choice that can't be shown falls back: no scores yet, no price moves, or nonsense saved", () => {
  localStorage.setItem("btp-classic-show", JSON.stringify({ stat: "last", price: "last" }));
  const { unmount } = show();
  expect(picker()).toHaveValue("owned");
  expect(button("After R1")).toHaveAttribute("aria-pressed", "true");
  unmount();
  localStorage.setItem("btp-classic-show", JSON.stringify({ stat: "toString", price: 4 }));
  show();
  expect(picker()).toHaveValue("owned");
});

/** Two rounds played: everybody projected at 80 and scoring 100, then 70. */
const twoPlayed = () => board({
  round: 2, rounds: [3, 4, 5, 6, 7, 8, 9, 10], next_start: "2999-01-01T00:00:00Z",
  past: { rounds: [{ round: 1, bye: false, scored: true }, { round: 2, bye: false, scored: true }],
    fixtures: { Geelong: [{ opponent: "Adelaide", home: false }, { opponent: "Footscray", home: true }] } },
  players: board().players.map((p) => ({ ...p, past: [[490_000, 6_000, 80, 100], [496_000, 4_000, 80, 70]] })),
});

test("going back shows what the squad scored beside the projection, with nothing to open, and the season's total", async () => {
  show(twoPlayed());
  expect(round()).toHaveTextContent(/Round 3 \d+ proj points Season so far: 850 points/);
  await userEvent.click(box("Ash"));
  await userEvent.click(button("Previous round: Round 2"));
  expect(screen.queryByRole("region", { name: "Sam Ash" })).toBeNull();
  expect(round()).toHaveTextContent("Round 2 350 points 400 proj · season 850");
  expect(box("Ash")).toBeDisabled();
  expect(box("Ash")).toHaveAccessibleName(/70 points scored in Round 2, 80 projected, \$496k/);
  expect(figure("Ash")).toBe("proj 80");
  expect(screen.getByRole("combobox", { name: "Stats" })).toBeDisabled();
  expect(screen.getByText("This is the squad on show now.")).toBeInTheDocument();
  await userEvent.click(button("Previous round: Round 1"));
  expect(round()).toHaveTextContent("Round 1 500 points");
  expect(button("Previous round")).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(button("List"));
  expect(screen.getByRole("row", { name: /Sam Ash/ })).toHaveTextContent(/\$490k.*80100\+20\.0$/);
});

test("the squad going into the next round is kept for looking back on, until the round starts", async () => {
  const rounds = () => JSON.parse(localStorage.getItem("btp-classic-rounds-2027") ?? "{}");
  const { unmount } = show({ ...twoPlayed(), next_start: "2020-01-01T00:00:00Z" });
  expect(rounds()).toEqual({});
  unmount();
  show(twoPlayed());
  await waitFor(() => expect(Object.keys(rounds())).toEqual(["3"]));
  expect(rounds()[3].slots).toEqual(OURS.slots);
  expect(rounds()[3].captain).toBe("Cox");
});

test("the squad kept for a round is the one shown for it", async () => {
  localStorage.setItem("btp-classic-rounds-2027", JSON.stringify({ 2: { ...WITH_HAY, captain: "Hay" } }));
  show(twoPlayed());
  await userEvent.click(button("Previous round: Round 2"));
  expect(boxes()).toContain("Hay");
  expect(box("Hay")).toHaveAccessibleName(/^Sam Hay, captain/);
  expect(screen.getByText("Your squad going into Round 2.")).toBeInTheDocument();
});

test("the toss-up mark comes before the stat", async () => {
  show(board({ players: board().players.map((p) => ({ ...p, owned: 20 })) }));
  const mark = await within(box("Bell")).findByTitle(/^Toss-up/);
  expect(mark.nextElementSibling).toHaveAttribute("data-stat", "owned");
});

test("a player with three positions shows their first letters", () => {
  show(board({ players: board().players.map((p) => (p.player_id === "Ash"
    ? { ...p, positions: ["DEF", "MID", "FWD"] } : p)) }));
  expect(box("Ash")).toHaveTextContent(/^GEEDMF90/);
});
