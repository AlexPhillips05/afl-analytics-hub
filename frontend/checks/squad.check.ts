// One past season played with one strategy (npm run squad:check). Inputs: data_pipeline/build_classic_seasons.py.
import fs from "node:fs";
import path from "node:path";

import highsLoader from "highs";
import { expect, test } from "vitest";

import { playSeason, type PastSeason } from "@/lib/classic-squad/play";
import type { Highs } from "@/lib/classic-squad/solve";

import { NAIVE, PLAIN } from "./squad-judge";

const FOLDER = process.env.SQUAD_FOLDER!;
const season = process.env.SQUAD_SEASON!;
const strategy = process.env.SQUAD_STRATEGY!;

test(`${season} ${strategy}`, async () => {
  const solver = (await highsLoader()) as unknown as Highs;
  let cut = 0;                                       // answers the time limit stopped short: they could differ on a re-run
  const highs: Highs = { solve: (lp, options) => {
    const r = solver.solve(lp, options);
    if (r.Status !== "Optimal" && r.Status !== "Infeasible") cut += 1;
    return r;
  } };
  const s: PastSeason = JSON.parse(fs.readFileSync(path.join(FOLDER, `season-${season}.json`), "utf8"));
  const baseline = strategy === NAIVE ? s.naive : strategy === PLAIN ? s.plain : null;      // both on points alone
  const [money, elite = 1] = baseline ? [0] : strategy.split("-").map((x) => Number(x.slice(1)));
  const played = playSeason(highs, s, baseline ?? s.ours, { money, elite });
  expect(played.rounds.length).toBeGreaterThanOrEqual(22);
  // A full side every round, or the inputs are wrong. No figures in the message: the results are seen together, once.
  expect(Math.min(...played.rounds) > 300, "a round was scored by too few players").toBe(true);
  expect(cut, "solves stopped by the time limit").toBe(0);
  fs.writeFileSync(path.join(FOLDER, `played-${season}-${strategy}.json`),
    JSON.stringify({ season: Number(season), strategy, ...played }));
});
