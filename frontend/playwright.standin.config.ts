import { tmpdir } from "node:os";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

// The weekly trades in a browser, against a season made up to be under way (e2e/standin/classic-board.mjs). Needs the
// API running on 8000: npm run test:e2e:trades.
// The site is built in a copy of this folder in the temp directory: a build here would rewrite next-env.d.ts and share
// .next with a `npm run dev` left running, and could pick up a file half edited. The packages are hard links where the
// temp directory allows it, so the copy takes a second and hardly any space. It is deleted at the end.
const COPY = path.join(tmpdir(), "btp-trades-site");
const LEFT_OUT = ["node_modules", ".next", ".vercel", ".env*", "__tests__", "checks", "e2e", "test-results",
  "playwright-report", "*.tsbuildinfo", "vitest.*", "playwright.*"];
const build = [
  `rm -rf "${COPY}" && mkdir "${COPY}"`,
  `tar -c ${LEFT_OUT.map((f) => `--exclude='./${f}'`).join(" ")} . | tar -x -C "${COPY}"`,
  `{ cp -al node_modules "${COPY}/" 2>/dev/null`
    + ` || { rm -rf "${COPY}/node_modules"; cp -R node_modules "${COPY}/"; }; }`,
  `cd "${COPY}"`, "node_modules/.bin/next build",
].join(" && ");

// Each project has its own board and site, so that moving one on a round leaves the other where it is.
const SITES = { desktop: { board: 8099, site: 3300 }, phone: { board: 8098, site: 3301 } };
const env = (board: number) => ({ API_URL: `http://localhost:${board}`, NEXT_TELEMETRY_DISABLED: "1" });
const on = ({ board, site }: { board: number; site: number }) => ({
  baseURL: `http://localhost:${site}`, board: `http://localhost:${board}`,
});
const stop = { signal: "SIGTERM", timeout: 5_000 } as const;

export default defineConfig<{ board: string }>({
  testDir: "./e2e/standin",
  workers: 2,
  timeout: 120_000,                                            // squads and trades are solved in the browser
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, ...on(SITES.desktop) },
    },
    { name: "phone", use: { ...devices["Pixel 7"], ...on(SITES.phone) } },
  ],
  // Started in this order, each once the one before answers.
  webServer: [
    {
      command: `node e2e/standin/classic-board.mjs ${SITES.desktop.board} ${SITES.phone.board}`,
      url: `http://localhost:${SITES.desktop.board}/round`, reuseExistingServer: false, timeout: 30_000,
    },
    {
      command: `trap 'rm -rf "${COPY}"' EXIT; trap 'exit 0' TERM INT; ${build} `
        + `&& node_modules/.bin/next start -p ${SITES.desktop.site}`,
      url: `http://localhost:${SITES.desktop.site}/about`, env: env(SITES.desktop.board), reuseExistingServer: false,
      timeout: 300_000, gracefulShutdown: stop,
    },
    {
      command: `cd "${COPY}" && exec node_modules/.bin/next start -p ${SITES.phone.site}`,
      url: `http://localhost:${SITES.phone.site}/about`, env: env(SITES.phone.board), reuseExistingServer: false,
      timeout: 30_000, gracefulShutdown: stop,
    },
  ],
});
