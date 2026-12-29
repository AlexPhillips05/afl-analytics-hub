import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

import { CASES } from "./checks/mock-draft-cases";

// The mock draft's simulation check (npm run mock:check): one project per league shape, so they run side by side.
export default defineConfig({
  test: {
    projects: Object.keys(CASES).map((name) => ({
      plugins: [tsconfigPaths()],
      test: { name, include: ["checks/mock-draft.check.ts"], environment: "node", env: { MOCK_CASE: name }, testTimeout: 300_000 },
    })),
  },
});
