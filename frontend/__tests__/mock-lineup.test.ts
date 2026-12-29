import { expect, test } from "vitest";
import { bestSide, type SidePlayer } from "@/lib/mock/lineup";
import { random } from "@/lib/mock/opinions";
import type { League } from "@/lib/draft/vorp";

const league: League = { leagueSize: 10, starters: { DEF: 1, MID: 1, RUC: 1, FWD: 1, FLEX: 1 }, bench: 2 };

/** Every way of filling the slots, tried in turn. */
function brute(players: SidePlayer[], slots: string[]): number {
  if (slots.length === 0) return 0;
  const [slot, ...rest] = slots;
  return Math.max(brute(players, rest), ...players.filter((p) => slot === "FLEX" || p.positions.includes(slot))
    .map((p) => p.points + brute(players.filter((q) => q !== p), rest)));
}

test("the best side matches trying every line-up", () => {
  const next = random(5), all = ["DEF", "MID", "RUC", "FWD"];
  for (let i = 0; i < 150; i++) {
    const players = Array.from({ length: 6 }, (_, k): SidePlayer => {
      const a = all[Math.floor(next() * 4)], b = all[Math.floor(next() * 4)];
      return { id: `p${k}`, positions: next() < 0.4 && a !== b ? [a, b] : [a], points: Math.round(next() * 1000) / 10 };
    });
    expect(bestSide(players, league).total).toBeCloseTo(brute(players, ["DEF", "MID", "RUC", "FWD", "FLEX"]), 6);
  }
});
