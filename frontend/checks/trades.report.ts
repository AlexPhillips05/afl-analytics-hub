// The verdict on every run (npm run trades:check, its last step): once only.
import fs from "node:fs";
import path from "node:path";

import { expect, test } from "vitest";

import { fileOf, judge, type Result, seasonMean, SEASONS, SEEDS, STRATEGIES, type Strategy } from "./trade-judge";
import type { TradeRun } from "./trade-play";

type Played = Result & TradeRun;
const FOLDER = process.env.TRADES_FOLDER!;
const REPORT = process.env.TRADES_REPORT!;

test("verdict", () => {
  if (process.env.TRADES_REHEARSE === "1") {
    console.log("ran");
    return;
  }
  // By name, so a run missing stops it.
  const results: Played[] = SEASONS.flatMap((season) => SEEDS.flatMap((seed) => STRATEGIES.map((strategy) =>
    JSON.parse(fs.readFileSync(path.join(FOLDER, fileOf(season, seed, strategy)), "utf8")))));
  expect(results.every((r) => Number.isFinite(r.points))).toBe(true);
  const verdict = judge(results);
  fs.writeFileSync(REPORT, JSON.stringify({ verdict, results }, null, 1), { flag: "wx" });
  const mean = (strategy: Strategy, of: (r: Played) => number) => {
    const mine = results.filter((r) => r.strategy === strategy);
    return mine.reduce((t, r) => t + of(r), 0) / mine.length;
  };
  console.table(STRATEGIES.map((strategy) => ({ strategy,
    ...Object.fromEntries(SEASONS.map((s) => [`in ${s}`, Math.round(seasonMean(results, s, strategy))])),
    mean: Math.round(mean(strategy, (r) => r.points)), trades: mean(strategy, (r) => r.trades),
    loopholes: mean(strategy, (r) => r.loopholes.tried), kept: mean(strategy, (r) => r.loopholes.kept) })));
  const line = (name: string, { mean: m, se, better }: typeof verdict.cash) =>
    console.log(`${name}: ${m.toFixed(0)} points a season (SE ${se.toFixed(0)}), better in ${better} of 5 seasons`);
  line("Money kept worth 0.5 against 0", verdict.cash);
  line("Our trades against the published rule", verdict.trades);
  console.log(`Use CASH ${verdict.rate}. Passed: ${verdict.passed}`);
});
