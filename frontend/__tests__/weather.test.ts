import { describe, expect, test } from "vitest";

import { wetTag } from "@/lib/weather";

describe("wetTag", () => {
  test("nothing below 5mm, for a roofed ground (null) or missing rain", () => {
    expect(wetTag(null)).toBeNull();
    expect(wetTag({ kind: "forecast", rain_mm: 4.9, wind_kmh: 20 })).toBeNull();
    expect(wetTag({ kind: "observed", rain_mm: null, wind_kmh: 20 })).toBeNull();
  });

  test("wet from 5mm, very wet from 15mm; forecast or on the day", () => {
    expect(wetTag({ kind: "forecast", rain_mm: 5, wind_kmh: null })).toEqual(
      { label: "Wet", detail: "5mm forecast", title: "Wet: 5mm of rain forecast at the ground on the day" });
    expect(wetTag({ kind: "observed", rain_mm: 22.4, wind_kmh: null })).toEqual(
      { label: "Very wet", detail: "22mm on the day", title: "Very wet: 22mm of rain at the ground on the day" });
  });
});

describe("applyWet", () => {
  const base = {
    fixture_id: "f1", player_id: "p1", name: "A B", status: "selected", position: null, expected_tog: 80,
    expected_score: 95, p10: 70, p50: 94, p90: 122, stats: {}, team: "Sydney", start_time: null, opponent: null,
  };

  test("unchanged without a wet score", async () => {
    const { applyWet } = await import("@/lib/weather");
    expect(applyWet({ ...base, wet_expected_score: null })).toEqual({ ...base, wet_expected_score: null });
  });

  test("the wet score becomes the shown expected score, the range moves with it, the model's own is kept", async () => {
    const { applyWet } = await import("@/lib/weather");
    const e = { ...base, wet_expected_score: 92.5 };
    const shown = applyWet(e);
    expect([shown.expected_score, shown.p10, shown.p50, shown.p90]).toEqual([92.5, 67.5, 91.5, 119.5]);
    expect(shown.unadjusted).toBe(e);
  });
});
