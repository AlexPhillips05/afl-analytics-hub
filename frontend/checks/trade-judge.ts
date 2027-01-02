// The trades check's verdict, by the rules written in the spec before it was run. Pure.
export type Strategy = "old" | "c0" | "c0.5";
export type Result = { season: number; seed: number; strategy: Strategy; points: number };

/** `old`: the published test's trading rule. The others: the page's trades, a dollar kept worth 0 or 0.5. */
export const STRATEGIES: Strategy[] = ["old", "c0", "c0.5"];
export const SEASONS = [2022, 2023, 2024, 2025, 2026];
/** Starting squads a season, each on slightly altered projections; 0: not altered. */
export const SEEDS = [0, 1, 2, 3];
export const fileOf = (season: number | string, seed: number, strategy: Strategy) =>
  `played-${season}-${seed}-${strategy}.json`;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const seasonMean = (results: Result[], season: number, strategy: Strategy) =>
  mean(results.filter((r) => r.season === season && r.strategy === strategy).map((r) => r.points));

/** The spec's rules, set before the run. */
export function judge(results: Result[]) {
  const seasons = [...new Set(results.map((r) => r.season))].sort();
  /** By season, as the starts within one share its luck. */
  const against = (a: Strategy, b: Strategy) => {
    const d = seasons.map((s) => seasonMean(results, s, a) - seasonMean(results, s, b));
    if (d.some(Number.isNaN)) throw new Error(`A season has no result for ${a} or ${b}`);
    const m = mean(d);
    return { mean: m, se: Math.sqrt(d.reduce((t, x) => t + (x - m) ** 2, 0) / (d.length - 1) / d.length),
      better: d.filter((x) => x > 0).length, by: Object.fromEntries(seasons.map((s, i) => [s, d[i]])) };
  };
  const cash = against("c0.5", "c0");
  const rate = cash.mean > 2 * cash.se && cash.better >= 4 ? 0.5 : 0;
  const trades = against(rate === 0 ? "c0" : "c0.5", "old");
  return { rate, cash, trades, passed: trades.mean > 0 && trades.better >= 4 };
}
