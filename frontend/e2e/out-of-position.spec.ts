import { expect, test } from "@playwright/test";

// Needs the API running with the real database (player_matches and AFL Fantasy positions, 2022 onward).
// The one dev server draws other tests' big grids meanwhile, which can hold a page up for several seconds.
const BUSY = { timeout: 20_000 };

test("the sub-nav reaches DPP watch, with both groups and no sideways scrolling", async ({ page }) => {
  await page.goto("/fantasy");
  await page.getByRole("navigation", { name: "Fantasy" }).getByRole("link", { name: "DPP watch" }).click();
  await expect(page).toHaveURL(/\/fantasy\/dpp-watch$/, BUSY);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("DPP watch");
  await expect(page.getByRole("heading", { name: /^Targets/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Be careful/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("Last 3 catches Sparrow's move to the centre bounces, and an absent player isn't listed", async ({ page }) => {
  await page.goto("/fantasy/dpp-watch?season=2026&round=4");
  await expect(async () => {
    await page.getByRole("link", { name: "Last 3" }).click();
    await expect(page).toHaveURL(/window=3/, { timeout: 2000 });
  }).toPass();
  await expect(page.locator("tr[data-player]").filter({ hasText: "Tom Sparrow" })).toContainText("Strong", BUSY);
  await expect(page.getByText("Nic Martin")).toHaveCount(0);
});

test("a past round can be filtered by role", async ({ page }) => {
  await page.goto("/fantasy/dpp-watch?season=2026&round=24");
  await expect(page.locator("tr[data-player]").first()).toBeVisible();
  // A choice made before the dev server's page has hydrated is lost, so retry until the URL takes it.
  await expect(async () => {
    await page.getByLabel("Playing as").selectOption("INS");
    await expect(page).toHaveURL(/playing=INS/, { timeout: 2000 });
  }).toPass();
  const rows = page.locator("tr[data-player]");
  await expect(rows.filter({ hasNotText: "Inside midfield" })).toHaveCount(0);
  await expect(rows).not.toHaveCount(0);
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/season=2026&round=24$/, BUSY);
});
