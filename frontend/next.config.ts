import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // next dev writes Next's agent rules into AGENTS.md (kept); turn off its "follow upgrade reminders" block:
  // upgrades are the developer's decision, not the CLI's (decided 2026-12-27).
  experimental: { agentUpgrade: false },
  // The Role data page was renamed Fantasy data (2026-12-24); old links keep working (the query string carries over).
  async redirects() {
    return [{ source: "/fantasy/roles", destination: "/fantasy/data", permanent: true }];
  },
};

export default nextConfig;
