import { expect, test } from "@playwright/test";

import { openFantasyNav } from "./fantasy-nav";

// Needs the API running with the real database (fixtures and fantasy projections, 2022 on).
const BUSY = { timeout: 20_000 };
const sideways = () => document.documentElement.scrollWidth - window.innerWidth;

test("the sub-nav reaches the bye planner; a round opens its players", async ({ page }) => {
  await page.goto("/fantasy");
  await (await openFantasyNav(page)).getByRole("link", { name: "Bye planner" }).click();
  await expect(page).toHaveURL(/\/fantasy\/byes$/, BUSY);
  const row = page.locator("tr[data-round]").first();
  await expect(async () => {
    await row.getByRole("button").click();
    await expect(row.getByRole("button")).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
  }).toPass();
  await expect(page.locator("tr[id^=bye-] li").first()).toBeVisible();
  for (const width of [320, 390, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(sideways), `${width}px`).toBeLessThanOrEqual(0);
  }
});

test("an earlier season is a URL, with its Opening Round and postponed games explained", async ({ page }) => {
  await page.goto("/fantasy/byes");
  await expect(async () => {
    await page.getByLabel("Season").selectOption("2025");
    await expect(page).toHaveURL(/season=2025/, { timeout: 2000 });
  }).toPass();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bye planner · 2025", BUSY);
  await expect(page.locator("tr[data-round]")).toHaveCount(8);
  await expect(page.getByText("Only 4 clubs played in the Opening Round")).toBeVisible();
  await expect(page.getByText("Essendon and Gold Coast Suns played twice in Round 24")).toBeVisible();
});

test("a season without data gets a way back", async ({ page }) => {
  await page.goto("/fantasy/byes?season=2015");
  await expect(page.getByText("No byes for that season")).toBeVisible();
});
