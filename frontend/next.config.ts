import type { NextConfig } from "next";

// Pages built per request from data that changes a few times a day. Vercel's CDN keeps each URL's built page for 5
// minutes (and may serve it for one more while it builds the next), so most visits don't run a function; a browser's
// refresh doesn't bypass it. Browsers themselves always ask again (max-age=0). Everything personal (lists, drafts)
// lives in the browser, so a shared copy is safe: never read cookies or headers in these pages. A deployment starts with
// an empty cache. The About pages are static already and must not be listed.
export const CACHED_PAGES = [
  "/", "/ladder", "/ladder/chances", "/ratings", "/brownlow", "/fantasy", "/fantasy/classic",
  "/fantasy/classic/prices", "/fantasy/data", "/fantasy/trends", "/fantasy/list",
  "/fantasy/dpp-watch", "/fantasy/with-without", "/fantasy/byes", "/fantasy/mock-draft", "/draft-room",
];
const CDN = "s-maxage=300, stale-while-revalidate=60";

const nextConfig: NextConfig = {
  // Only the AWS standby's image (frontend/Dockerfile) sets this: a self-contained server. Vercel doesn't need it.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // The Classic squad solver on the server (lib/classic-squad/first.ts). Bundled, its highs.wasm is left out of the
  // files traced for the server and it fails to load; as an ordinary package all of it is traced (Vercel, standalone).
  serverExternalPackages: ["highs"],
  // next dev writes Next's agent rules into AGENTS.md (kept); turn off its "follow upgrade reminders" block:
  // upgrades are the developer's decision, not the CLI's (decided 2026-12-27).
  experimental: { agentUpgrade: false },
  async headers() {
    return CACHED_PAGES.map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: `public, max-age=0, ${CDN}` },
        { key: "Vercel-CDN-Cache-Control", value: CDN },
      ],
    }));
  },
  // The Role data page was renamed Fantasy data (2026-12-24); old links keep working (the query string carries over).
  async redirects() {
    return [{ source: "/fantasy/roles", destination: "/fantasy/data", permanent: true }];
  },
};

export default nextConfig;
