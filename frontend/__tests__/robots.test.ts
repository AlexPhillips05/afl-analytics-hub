import { expect, test } from "vitest";

import robots from "@/app/robots";

test("crawlers skip the ?season/round/sort variants; link previews may open any link", () => {
  const rules = robots().rules as { userAgent: string | string[]; allow?: string; disallow?: string[] }[];
  expect(rules.find((r) => r.userAgent === "*")!.disallow).toContain("/*?");
  const previews = rules.find((r) => r.userAgent.includes("LinkedInBot"))!;
  expect(previews.allow).toBe("/");
  expect(previews.disallow).toBeUndefined();
});
