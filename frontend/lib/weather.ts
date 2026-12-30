import type { FantasyEstimate, FixtureWeather } from "@/lib/api";

// The rain bands of data_pipeline/weather/wet.py (WET, VERY_WET): keep them the same.
export const WET_MM = 5;
export const VERY_WET_MM = 15;

/**
 * The wet tag for a game: "Wet" from 5mm of rain on the day at the ground, "Very wet" from 15mm, with the amount and
 * whether it is a forecast or what fell. Null when dry, roofed (no weather) or unknown.
 */
export function wetTag(weather: FixtureWeather | null | undefined) {
  const rain = weather?.rain_mm;
  if (!weather || rain === null || rain === undefined || rain < WET_MM) return null;
  const label = rain >= VERY_WET_MM ? "Very wet" : "Wet";
  const mm = `${Math.round(rain)}mm`;
  const forecast = weather.kind === "forecast";
  return {
    label,
    detail: forecast ? `${mm} forecast` : `${mm} on the day`,
    title: forecast ? `${label}: ${mm} of rain forecast at the ground on the day` : `${label}: ${mm} of rain at the ground on the day`,
  } as const;
}

/**
 * This round's estimate as shown: with a wet-adjusted score (5mm+ of rain at the ground; adopted by
 * fit_fantasy_wet.py), that score is the expected score and the 10-90% range moves with it; `unadjusted` keeps the
 * model's own (the player panel's working). Unchanged without one.
 */
export function applyWet(e: FantasyEstimate): FantasyEstimate {
  const wet = e.wet_expected_score;
  if (wet === null || wet === undefined) return e;
  const delta = wet - e.expected_score;
  return { ...e, expected_score: wet, p10: e.p10 + delta, p50: e.p50 + delta, p90: e.p90 + delta, unadjusted: e };
}

/** The score cell's title when a wet adjustment moved it, to two decimals as the cell shows. */
export const wetScoreTitle = (e: FantasyEstimate) =>
  e.unadjusted ? `Wet-adjusted from the model's ${e.unadjusted.expected_score.toFixed(2)}` : undefined;
