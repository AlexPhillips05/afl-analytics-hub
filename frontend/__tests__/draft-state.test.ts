import { describe, expect, test } from "vitest";

import { draftReducer } from "@/lib/draft/state";
import { draftKey, parseDraft, readDraft, writeDraft } from "@/lib/draft/storage";
import { emptyDraft, type DraftState } from "@/lib/draft/types";

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

const withPicks = (...picks: DraftState["picks"]): DraftState => ({ ...emptyDraft(), picks });

describe("draftReducer", () => {
  test("mark appends to the log; marking again with another kind moves him to the end", () => {
    let s = draftReducer(emptyDraft(), { type: "mark", playerId: "a", kind: "taken" });
    s = draftReducer(s, { type: "mark", playerId: "b", kind: "drafted" });
    s = draftReducer(s, { type: "mark", playerId: "a", kind: "drafted" });
    expect(s.picks).toEqual([{ player_id: "b", kind: "drafted" }, { player_id: "a", kind: "drafted" }]);
    expect(draftReducer(s, { type: "mark", playerId: "a", kind: "drafted" })).toBe(s);
  });

  test("mark stores the player's name when given", () => {
    const s = draftReducer(emptyDraft(), { type: "mark", playerId: "a", kind: "drafted", name: "Ann Def" });
    expect(s.picks).toEqual([{ player_id: "a", kind: "drafted", name: "Ann Def" }]);
    expect(draftReducer(emptyDraft(), { type: "mark", playerId: "a", kind: "taken" }).picks[0]).not.toHaveProperty("name");
  });

  test("unmark, undo and clear", () => {
    const s = withPicks({ player_id: "a", kind: "taken" }, { player_id: "b", kind: "drafted" });
    expect(draftReducer(s, { type: "unmark", playerId: "a" }).picks).toEqual([{ player_id: "b", kind: "drafted" }]);
    expect(draftReducer(s, { type: "undo" }).picks).toEqual([{ player_id: "a", kind: "taken" }]);
    expect(draftReducer(s, { type: "clear" }).picks).toEqual([]);
    expect(draftReducer(emptyDraft(), { type: "undo" }).picks).toEqual([]);
  });

  test("pin, swap and unpin", () => {
    const s = withPicks({ player_id: "a", kind: "drafted", pin: "DEF" }, { player_id: "b", kind: "drafted" });
    const pinned = draftReducer(s, { type: "pin", playerId: "b", group: "DEF", swap: { playerId: "a", group: "MID" } });
    expect(pinned.picks).toEqual([
      { player_id: "a", kind: "drafted", pin: "MID" }, { player_id: "b", kind: "drafted", pin: "DEF" },
    ]);
    const swapUnpinned = draftReducer(s, { type: "pin", playerId: "b", group: "DEF", swap: { playerId: "a" } });
    expect(swapUnpinned.picks[0]).toEqual({ player_id: "a", kind: "drafted" });
    expect(draftReducer(pinned, { type: "unpin", playerId: "b" }).picks[1]).toEqual({ player_id: "b", kind: "drafted" });
  });

  test("settings, choose and rankings", () => {
    let s = draftReducer(emptyDraft(), { type: "settings", settings: { missing: "leave" } });
    expect(s.settings.missing).toBe("leave");
    s = draftReducer(s, { type: "choose", source: "yours" });
    expect(s.chosen).toBe(true);
    expect(s.settings.source).toBe("yours");
    s = draftReducer(s, { type: "rankings", rankings: null });
    expect(s.settings.source).toBe("model");
  });

  test("removing the imported CSV while on My list keeps My list", () => {
    const rankings = { fileName: "a.csv", importedAt: "2026-12-24", rows: {} };
    let s = draftReducer(emptyDraft(), { type: "rankings", rankings });
    s = draftReducer(s, { type: "choose", source: "list" });
    s = draftReducer(s, { type: "rankings", rankings: null });
    expect(s.rankings).toBeNull();
    expect(s.settings.source).toBe("list");
  });
});

describe("storage", () => {
  test("round trip, one key per season", () => {
    const store = memory();
    const state = withPicks({ player_id: "a", kind: "taken" });
    expect(writeDraft(2027, state, store)).toBe(true);
    expect(store.data.has(draftKey(2027))).toBe(true);
    expect(readDraft(2027, store)).toEqual({ state, notice: "none" });
    expect(readDraft(2026, store)).toEqual({ state: emptyDraft(), notice: "none" });
  });

  test("corrupt or unknown-version data is dropped with a notice", () => {
    const store = memory();
    store.setItem(draftKey(2027), "{not json");
    expect(readDraft(2027, store)).toEqual({ state: emptyDraft(), notice: "reset" });
    store.setItem(draftKey(2027), JSON.stringify({ ...emptyDraft(), version: 99 }));
    expect(readDraft(2027, store).notice).toBe("reset");
  });

  test("no storage: works for the session with a notice", () => {
    expect(readDraft(2027, null)).toEqual({ state: emptyDraft(), notice: "unavailable" });
    expect(writeDraft(2027, emptyDraft(), null)).toBe(false);
  });

  test("parseDraft validates picks, settings and rankings", () => {
    expect(parseDraft({ ...emptyDraft(), picks: [{ player_id: 1, kind: "taken" }] })).toBeNull();
    expect(parseDraft({ ...emptyDraft(), picks: [{ player_id: "a", kind: "stolen" }] })).toBeNull();
    expect(parseDraft({ ...emptyDraft(), picks: [{ player_id: "a", kind: "drafted", pin: "WING" }] })).toBeNull();
    expect(parseDraft({ ...emptyDraft(), picks: [{ player_id: "a", kind: "drafted", name: 5 }] })).toBeNull();
    expect(parseDraft({ ...emptyDraft(), picks: [{ player_id: "a", kind: "drafted", name: "Ann" }] })).not.toBeNull();
    expect(parseDraft({ ...emptyDraft(), settings: { ...emptyDraft().settings, missing: "drop" } })).toBeNull();
    expect(parseDraft({
      ...emptyDraft(), rankings: { fileName: "a.csv", importedAt: "2026-12-19", rows: { p1: { avg: "lots" } } },
    })).toBeNull();
    const good = { ...emptyDraft(), rankings: { fileName: "a.csv", importedAt: "2026-12-19", rows: { p1: { avg: 99, games: 20 } } } };
    expect(parseDraft(good)).toEqual(good);
  });
});
