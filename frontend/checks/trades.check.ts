// One past season played with one way of trading from one start (npm run trades:check). Inputs:
// data_pipeline/build_classic_seasons.py --trades, and for `old` the published test's own projections.
import fs from "node:fs";
import path from "node:path";

import highsLoader from "highs";
import { expect, test } from "vitest";

import type { Highs } from "@/lib/classic-squad/solve";

import { fileOf, type Strategy } from "./trade-judge";
import { playTrades, type TradeSeason } from "./trade-play";

const FOLDER = process.env.TRADES_FOLDER!;
const season = process.env.TRADES_SEASON!;
const seed = Number(process.env.TRADES_SEED);
const strategy = process.env.TRADES_STRATEGY as Strategy;
const rehearsing = process.env.TRADES_REHEARSE === "1";

/** Without the baselines, which aren't played here: a season's file is 30 MB. */
function read(folder: string): TradeSeason {
  const s = JSON.parse(fs.readFileSync(path.join(folder, `season-${season}.json`), "utf8"));
  delete s.naive;
  delete s.plain;
  return s;
}

test(`${season} ${seed} ${strategy}`, async () => {
  const highs = (await highsLoader()) as unknown as Highs;
  let s = read(FOLDER);
  if (strategy === "old") {
    const { ours } = read(path.join(FOLDER, ".."));
    // Every strategy must start with the same squad.
    expect(JSON.stringify(ours[0]) === JSON.stringify(s.ours[0]), "pre-season projections differ").toBe(true);
    s = { ...s, ours };
  }
  const began = performance.now();
  const played = playTrades(highs, s, strategy, seed, rehearsing ? 4 : undefined);
  const seconds = (performance.now() - began) / 1000;
  // A full side every round, or the inputs are wrong. No figures in the message: the results are seen together, once.
  expect(Math.min(...played.rounds) > 300, "a round was scored by too few players").toBe(true);
  if (rehearsing) {
    console.log("ran");
    return;
  }
  expect(played.rounds.length).toBeGreaterThanOrEqual(22);
  fs.writeFileSync(path.join(FOLDER, fileOf(season, seed, strategy)),
    JSON.stringify({ season: Number(season), seed, strategy, seconds, ...played }));
});
