import { expect, test } from "vitest";

import { UPCOMING } from "@/lib/samples";
import { eloPoints, roundMark, working } from "@/lib/working";

test("the working adds up as printed and lands on the Elo engine's win probability", () => {
  // Real stored values for Sydney v Geelong, 2027 Round 1 (home_win_prob 0.6151)
  const w = working({ home_elo: 1638.7787, away_elo: 1624.3697, home_vai: 74.3386, away_vai: 7.273 });
  // Printed parts add up: 1639 + 74 = 1713, 1624 + 7 = 1631, gap 82 -> 61.6% (stored: 61.5%)
  expect([w.homeStrength, w.awayStrength, w.gap]).toEqual([1713, 1631, 82]);
  expect(w.homeWinProb).toBeCloseTo(0.6159, 4);
  expect(working(UPCOMING).homeStrength).toBe(1713);
});

test("Elo points: whole numbers, true minus, optional plus", () => {
  expect(eloPoints(1638.78)).toBe("1639");
  expect(eloPoints(-4.1, true)).toBe("−4");
  expect(eloPoints(74.3, true)).toBe("+74");
});

test("round marks", () => {
  expect(roundMark("Round 1")).toBe("R1");
  expect(roundMark("Opening Round")).toBe("OR");
  expect(roundMark("Grand Final")).toBe("GF");
  expect(roundMark("Qualifying & Elimination Finals")).toBe("F1");
  expect(roundMark("Finals Week 3")).toBe("FW3");
});

test("a lineup adjustment joins each side's strength", () => {
  const w = working({ home_elo: 1600, away_elo: 1600, home_vai: 50, away_vai: 0, home_lineup: -30.4, away_lineup: null });
  expect([w.homeLineup, w.awayLineup, w.homeStrength, w.awayStrength, w.gap]).toEqual([-30, null, 1620, 1600, 20]);
});
