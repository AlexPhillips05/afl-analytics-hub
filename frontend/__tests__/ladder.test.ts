import { describe, expect, test } from "vitest";

import type { Ladder } from "@/lib/api";
import { chance, finishSummary, likelyRange, ordinal, statusLabel } from "@/lib/ladder";

const base: Ladder = {
  season: 2027, finals_spots: 10, as_of: null, latest_round: null, status: "pre-season", projection_run: null,
  points_per_elo: null, teams: [],
};

describe("ladder helpers", () => {
  test("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(
      ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
  });

  test("chances never claim certainty they don't have", () => {
    expect(chance(0)).toBe("–");
    expect(chance(0.0004)).toBe("<1%");
    expect(chance(0.314)).toBe("31%");
    expect(chance(0.9996)).toBe(">99%");
    expect(chance(1)).toBe("100%");
  });

  test("status label", () => {
    expect(statusLabel(base)).toBe("Pre-season");
    expect(statusLabel({ ...base, status: "in-progress", latest_round: "Round 6" })).toBe("After Round 6");
    expect(statusLabel({ ...base, status: "in-progress" })).toBe("In progress");
    expect(statusLabel({ ...base, status: "final" })).toBe("Final ladder");
  });

  test("the most likely range grows from the most likely place until it covers 80%", () => {
    const positions = [0.05, 0.3, 0.35, 0.2, 0.1];
    const r = likelyRange(positions);
    expect([r.from, r.to]).toEqual([2, 4]);
    expect(r.share).toBeCloseTo(0.85);
    const certain = likelyRange([0, 1, 0]);
    expect([certain.from, certain.to]).toEqual([2, 2]);
    expect(certain.share).toBeCloseTo(1);
  });

  test("finish summary for screen readers", () => {
    expect(finishSummary([0.05, 0.3, 0.35, 0.2, 0.1])).toBe("Most likely 3rd (35%); 85% chance of 2nd to 4th");
    expect(finishSummary([0, 1, 0])).toBe("Finishes 2nd");
  });

  test("a near-certain share never rounds up to 100%", () => {
    expect(finishSummary([0.9997, 0.0003])).toBe("Most likely 1st (>99%); >99% chance of 1st");
  });

  test("a single-place range is named once, not as a span", () => {
    expect(finishSummary([0.1, 0.85, 0.05])).toBe("Most likely 2nd (85%); 85% chance of 2nd");
  });
});
