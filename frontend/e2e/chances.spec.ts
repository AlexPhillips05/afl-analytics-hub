import { expect, test } from "@playwright/test";

// Needs the API running with the real database (2026 finals chances seeded).

test("season chances opens from the Ladder's tabs and follows the measure", async ({ page }) => {
  await page.goto("/ladder/chances?season=2026");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const clubs = page.getByRole("rowheader");
  await expect(clubs).toHaveCount(18);
  await page.getByRole("button", { name: "Top 4" }).click();
  await expect(page).toHaveURL(/measure=top4/);
  await expect(page.getByRole("button", { name: "Top 4" })).toHaveAttribute("aria-pressed", "true");
});

test("the page never scrolls sideways", async ({ page }) => {
  for (const path of ["/ladder/chances?season=2026", "/ladder/chances", "/about/glossary"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
  }
});

test("the bookmakers' group opens the strip of different tips", async ({ page }) => {
  await page.goto("/?season=2026");
  const strip = page.getByRole("img", { name: /^Where our tips differed from the bookmakers'/ });
  await expect(strip.filter({ visible: true })).toHaveCount(0);
  await page.getByRole("button", { name: /Bookmakers/ }).filter({ visible: true }).first().click();
  await expect(strip.filter({ visible: true })).toHaveCount(1);
});
