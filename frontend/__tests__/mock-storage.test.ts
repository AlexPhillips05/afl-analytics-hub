import { expect, test } from "vitest";

import { mockKey, parseMock, readMock, readSetup, SETUP_KEY, writeMock, writeSetup } from "@/lib/mock/storage";
import { DEFAULT_SETUP } from "@/lib/mock/types";

import { draftOf, memory, setup } from "./mock-fixtures";

test("a draft and the setup come back as saved", () => {
  const store = memory(), draft = { ...draftOf(), picks: ["p2", "p1"], queue: ["p9"] };
  expect(writeMock(draft, store)).toBe(true);
  expect(readMock(2027, store)).toEqual(draft);
  expect(readMock(2028, store)).toBeNull();
  writeSetup(setup({ speed: "fast", position: "random" }), store);
  expect(readSetup(store)).toEqual(setup({ speed: "fast", position: "random" }));
});

test("anything invalid counts as nothing saved", () => {
  const d = draftOf();
  const bad: object[] = [
    { version: 2 }, { season: 2026 }, { userTeam: 6 }, { order: "tips" }, { timer: 45 }, { picks: ["p1", "p1"] },
    { picks: ["ghost"] }, { queue: ["ghost"] }, { market: [{ id: "p1" }] }, { league: { ...d.league, leagueSize: 7 } },
    { league: { ...d.league, basis: "week" } },
  ];
  expect(parseMock(d, 2027)).not.toBeNull();
  for (const change of bad) expect(parseMock({ ...d, ...change }, 2027)).toBeNull();
  const store = memory();
  store.setItem(mockKey(2027), "{not json");
  store.setItem(SETUP_KEY, JSON.stringify({ ...setup(), position: 9 }));
  expect(readMock(2027, store)).toBeNull();
  expect(readSetup(store)).toEqual(DEFAULT_SETUP);
});

test("no storage, or a full one, says so", () => {
  expect(writeMock(draftOf(), null)).toBe(false);
  const full = { ...memory(), setItem: () => { throw new Error("quota"); } } as Storage;
  expect(writeMock(draftOf(), full)).toBe(false);
});
