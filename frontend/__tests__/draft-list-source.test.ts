import { describe, expect, test } from "vitest";

import { draftView } from "@/components/draft/draft-board";
import type { FantasyBoard, FantasyPlayerRow } from "@/lib/api";
import { parseDraft } from "@/lib/draft/storage";
import { emptyDraft } from "@/lib/draft/types";
import { parseFantasyParams } from "@/lib/fantasy";
import type { PreDraftList } from "@/lib/list/types";

const row = (id: string, positions: string[], avg: number): FantasyPlayerRow => ({
  player_id: id, name: id, team: "Carlton", positions, position_fallback: false, games_so_far: 0,
  avg_so_far: null, expected_games_remaining: 20, expected_rest_avg: avg, expected_season_avg: avg,
  expected_season_total: avg * 20, season_avg_p10: avg - 10, season_avg_p90: avg + 10, season_total_p10: 0,
  season_total_p90: 0, chance_next: 0.9, af_proj_avg: null, af_status: null, ppr: 0, vorp: 0, vorp_position: null, rank: 1,
});

const board = { season: 2027, round: -1, source: "live", remaining_rounds: 24, settings: {},
  players: [row("a", ["MID"], 110), row("b", ["DEF"], 100), row("c", ["DEF"], 90)] } as unknown as FantasyBoard;
const list: PreDraftList = { version: 1, season: 2027, source: "avg", updatedAt: "x",
  entries: [{ kind: "player", id: "c", name: "c" }, { kind: "tier", key: "t" }, { kind: "player", id: "a", name: "a" },
    { kind: "player", id: "b", name: "b" }] };
const params = parseFantasyParams({ draft: "1" });
const listState = () => ({ ...emptyDraft(), chosen: true, settings: { ...emptyDraft().settings, source: "list" as const } });

describe("draft mode with My list", () => {
  test("board follows the list with its tiers; best DEF is the list's first DEF", () => {
    const view = draftView(board, params, listState(), list);
    expect(view.shown.map((r) => r.player_id)).toEqual(["c", "a", "b"]);
    expect(view.groups?.map((g) => g.label)).toEqual(["Tier 1", "Tier 2"]);
    expect(view.best.byPosition.DEF).toBe("c");
  });
  test("taken players leave the list order; no list falls back to the model", () => {
    const state = { ...listState(), picks: [{ player_id: "c", kind: "taken" as const }] };
    expect(draftView(board, params, state, list).shown.map((r) => r.player_id)).toEqual(["a", "b"]);
    expect(draftView(board, params, state, null).groups).toBeUndefined();
  });
  test("a board player missing from the list comes last, in 'Not in your list'", () => {
    const bigger = { ...board, players: [...board.players, row("d", ["FWD"], 120)] } as FantasyBoard;
    const view = draftView(bigger, params, listState(), list);
    expect(view.shown.map((r) => r.player_id)).toEqual(["c", "a", "b", "d"]);
    const last = view.groups!.at(-1)!;
    expect(last.label).toBe("Not in your list");
    expect(last.rows.map((r) => r.player_id)).toEqual(["d"]);
  });
  test("saved drafts with source list parse", () => {
    expect(parseDraft({ ...emptyDraft(), settings: { ...emptyDraft().settings, source: "list" } })).not.toBeNull();
  });
});
