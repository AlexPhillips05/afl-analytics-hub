// The verdict on every season played (npm run squad:check, its last step): once only.
import fs from "node:fs";
import path from "node:path";

import { expect, test } from "vitest";

import { judge, STRATEGIES, type Result } from "./squad-judge";

const FOLDER = process.env.SQUAD_FOLDER!;
const REPORT = path.join(FOLDER, "..", "classic_squad_check.json");

test("verdict", () => {
  const results: (Result & { trades: number; value: number })[] = fs.readdirSync(FOLDER)
    .filter((f) => f.startsWith("played-")).sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(FOLDER, f), "utf8")));
  expect(results).toHaveLength(5 * STRATEGIES.length);
  const verdict = judge(results);
  fs.writeFileSync(REPORT, JSON.stringify({ verdict, results }, null, 1));
  const points = (season: number, strategy: string) =>
    Math.round(results.find((r) => r.season === season && r.strategy === strategy)!.points);
  console.table(STRATEGIES.map((strategy) => ({ strategy,
    ...Object.fromEntries(verdict.seasons.map(({ season }) => [season, points(season, strategy)])) })));
  console.table(verdict.seasons);
  console.log(`Use money ${verdict.money}, elite ${verdict.elite}. Beats last season's averages: ${verdict.passed}`);
  console.log(`Beats last season's averages with our chances of playing: ${verdict.beatsPlain}`);
});
