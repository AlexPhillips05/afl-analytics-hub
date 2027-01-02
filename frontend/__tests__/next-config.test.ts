import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

import nextConfig, { CACHED_PAGES } from "@/next.config";

test("the data pages are kept by the CDN for 5 minutes, and browsers always ask again", async () => {
  const rules = await nextConfig.headers!();
  expect(rules.map((r) => r.source)).toEqual(CACHED_PAGES);
  for (const { headers } of rules) {
    expect(headers).toContainEqual({ key: "Cache-Control", value: "public, max-age=0, s-maxage=300, stale-while-revalidate=60" });
    expect(headers).toContainEqual({ key: "Vercel-CDN-Cache-Control", value: "s-maxage=300, stale-while-revalidate=60" });
  }
});

test("a page shared between visitors never reads cookies or request headers", () => {
  for (const path of CACHED_PAGES) {
    const file = `app${path === "/" ? "" : path}/page.tsx`;
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).not.toContain("next/headers");
  }
});

// Next builds a page that reads nothing from the request once, at build time, and never again: its prices would stay as
// they were at the last deployment. `next dev` doesn't show it.
test("every data page is built per request", () => {
  for (const path of CACHED_PAGES) {
    const page = readFileSync(`app${path === "/" ? "" : path}/page.tsx`, "utf8");
    expect(page, path).toMatch(/await searchParams|export const dynamic = "force-dynamic"/);
  }
});
