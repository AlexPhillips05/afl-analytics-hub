import fs from "node:fs";
import path from "node:path";

import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

import { STRATEGIES } from "./checks/squad-judge";

// Past Classic seasons played by the squad solver (npm run squad:check): one project per season and strategy, side by
// side; then the verdict (SQUAD_STEP=report). Run once: its result sets lib/classic-squad/value.ts SETTINGS.
const SQUAD_FOLDER = path.resolve(import.meta.dirname, "../data_pipeline/data/classic");
if (fs.existsSync(path.join(SQUAD_FOLDER, "../classic_squad_check.json"))) {
  throw new Error("Already run: data_pipeline/data/classic_squad_check.json. Its seasons are used up.");
}
const project = (name: string, file: string, env: Record<string, string> = {}) => ({
  plugins: [tsconfigPaths()],
  test: { name, include: [file], environment: "node" as const, env: { SQUAD_FOLDER, ...env }, testTimeout: 900_000 },
});

export default defineConfig({
  test: {
    maxWorkers: 10,
    reporters: ["default"],          // Vitest hides a passing test's output from agents: the verdict is printed
    projects: process.env.SQUAD_STEP === "report" ? [project("verdict", "checks/squad.report.ts")]
      : [2022, 2023, 2024, 2025, 2026].flatMap((season) => STRATEGIES.map((strategy) =>
        project(`${season}-${strategy}`, "checks/squad.check.ts",
          { SQUAD_SEASON: String(season), SQUAD_STRATEGY: strategy }))),
  },
});
