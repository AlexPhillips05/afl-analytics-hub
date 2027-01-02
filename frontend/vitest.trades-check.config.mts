import fs from "node:fs";
import path from "node:path";

import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

import { SEASONS, SEEDS, STRATEGIES } from "./checks/trade-judge";

// Past Classic seasons played with trades (npm run trades:check): one project per season, start and way of trading,
// side by side; then the verdict (TRADES_STEP=report). Run once: its result sets lib/classic-squad/value.ts CASH.
// TRADES_REHEARSE=1 plays four rounds of 2022, and shows and keeps no result.
const TRADES_FOLDER = path.resolve(import.meta.dirname, "../data_pipeline/data/classic/trades");
const TRADES_REPORT = path.join(TRADES_FOLDER, "../../classic_trades_check.json");
const TRADES_REHEARSE = process.env.TRADES_REHEARSE ?? "";
if (!["", "1"].includes(TRADES_REHEARSE)) throw new Error("TRADES_REHEARSE is 1 or not set");   // no run by mistake
if (fs.existsSync(TRADES_REPORT)) {
  throw new Error("Already run: data_pipeline/data/classic_trades_check.json. Its seasons are used up.");
}
const project = (name: string, file: string, env: Record<string, string> = {}) => ({
  plugins: [tsconfigPaths()],
  test: { name, include: [file], environment: "node" as const, testTimeout: 1_800_000,
    env: { TRADES_FOLDER, TRADES_REPORT, TRADES_REHEARSE, ...env } },
});

export default defineConfig({
  test: {
    maxWorkers: 10,
    reporters: ["default"],          // Vitest hides a passing test's output from agents: the verdict is printed
    projects: process.env.TRADES_STEP === "report" ? [project("verdict", "checks/trades.report.ts")]
      : (TRADES_REHEARSE ? [2022] : SEASONS).flatMap((season) => SEEDS.flatMap((seed) => STRATEGIES.map((strategy) =>
        project(`${season}-${seed}-${strategy}`, "checks/trades.check.ts",
          { TRADES_SEASON: String(season), TRADES_SEED: String(seed), TRADES_STRATEGY: strategy })))),
  },
});
