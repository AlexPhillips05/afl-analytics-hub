import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Role data page was renamed Fantasy data (2026-12-24); old links keep working (the query string carries over).
  async redirects() {
    return [{ source: "/fantasy/roles", destination: "/fantasy/data", permanent: true }];
  },
};

export default nextConfig;
