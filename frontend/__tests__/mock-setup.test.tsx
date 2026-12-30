import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { MockSetupForm } from "@/components/mock/setup-form";
import { writeList } from "@/lib/list/storage";
import { OWNER_KEY, readMock, readSetup, writeMock } from "@/lib/mock/storage";

import { board, draftOf } from "./mock-fixtures";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const open = vi.fn<() => Window | null>(() => window);
let phone = false;
beforeEach(() => {
  localStorage.clear();
  open.mockClear();
  push.mockClear();
  phone = false;
  vi.stubGlobal("open", open);
  vi.stubGlobal("matchMedia", () => ({ matches: phone, addEventListener: () => {}, removeEventListener: () => {} }));
});
const show = (count = 160) => render(<MockSetupForm season={2027} rows={board(count).players} />);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("start saves the draft as set up and opens the room in a new tab", () => {
  show();
  fireEvent.change(screen.getByLabelText("Teams"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("Your position"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Your clock"), { target: { value: "30" } });
  click("Board on top");
  click("Start draft");
  expect(open).toHaveBeenCalledWith("/draft-room", "_blank");
  expect(readMock(2027)).toMatchObject({ userTeam: 2, timer: 30, picks: [], league: { leagueSize: 8 } });
  expect(readSetup()).toMatchObject({ layout: "top", position: 3 });
});

test("a seat the league no longer has goes back to random", () => {
  show();
  fireEvent.change(screen.getByLabelText("Your position"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Teams"), { target: { value: "6" } });
  expect(screen.getByLabelText("Your position")).toHaveValue("random");
});

test("a draft under way can be resumed, and is only replaced after asking", () => {
  const old = { ...draftOf(), picks: ["p1"] };
  writeMock(old);
  show();
  expect(screen.getByText(/pick 1.2, round 1/)).toBeInTheDocument();
  click("Resume draft");
  expect(open).toHaveBeenCalledTimes(1);
  click("Start draft");
  expect(readMock(2027)).toEqual(old);
  click("Keep it");
  expect(readMock(2027)).toEqual(old);
  click("Start draft");
  click("Replace it");
  expect(readMock(2027)!.picks).toEqual([]);
});

test("a league bigger than the player list can't start, and says why", () => {
  show(100);
  expect(screen.getByRole("button", { name: "Start draft" })).toBeDisabled();
  expect(screen.getByText("This league drafts 120 players, but only 100 are listed.")).toBeInTheDocument();
});

test("on phones, or when the browser blocks the tab, the room opens in this one", () => {
  phone = true;
  const first = show();
  click("Start draft");
  expect(open).not.toHaveBeenCalled();
  expect(push).toHaveBeenCalledWith("/draft-room");
  first.unmount();
  phone = false;
  open.mockReturnValueOnce(null);
  show();
  click("Resume draft");
  expect(push).toHaveBeenCalledTimes(2);
});

test("a saved draft is deleted only after asking, and an open room lets go of it", () => {
  writeMock({ ...draftOf(), picks: ["p1"] });
  show();
  click("Delete draft");
  click("Cancel");
  expect(readMock(2027)).not.toBeNull();
  click("Delete draft");
  click("Delete it");
  expect(readMock(2027)).toBeNull();
  expect(localStorage.getItem(OWNER_KEY)).toBe('"setup"');
  expect(screen.queryByRole("region", { name: "Your saved draft" })).toBeNull();
  click("Start draft");                                    // nothing left to replace
  expect(readMock(2027)!.picks).toEqual([]);
});

test("the player list's order is chosen here; the pre-draft list only once one is saved", () => {
  const first = show();
  const sort = () => screen.getByLabelText("Sort players by");
  expect(sort()).toHaveValue("market");
  expect(screen.getByRole("option", { name: "Pre-draft list (none saved)" })).toBeDisabled();
  fireEvent.change(sort(), { target: { value: "vorp" } });
  expect(readSetup().sort).toBe("vorp");
  first.unmount();
  writeList(2027, { version: 1, season: 2027, source: "avg", updatedAt: "", entries: [{ kind: "player", id: "p9", name: "Nine" }] });
  show();
  expect(sort()).toHaveValue("vorp");
  expect(screen.getByRole("option", { name: "Pre-draft list" })).toBeEnabled();
  fireEvent.change(sort(), { target: { value: "list" } });
  expect(readSetup().sort).toBe("list");
});
