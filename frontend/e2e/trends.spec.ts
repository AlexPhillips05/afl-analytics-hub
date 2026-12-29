import { expect, test } from "@playwright/test";

import { openFantasyNav } from "./fantasy-nav";

// Needs the API running with the real database (player_trends: 2027 live pre-season, backtest 2021-2026).

test("the sub-nav links Rankings and Player trends", async ({ page }) => {
  await page.goto("/fantasy");
  const nav = await openFantasyNav(page);
  await expect(nav.getByRole("link", { name: "Rankings" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Player trends" }).click();
  await expect(page).toHaveURL(/\/fantasy\/trends/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Player trends");
});

test("a backtest round lists movers, and the views and direction change the URL", async ({ page }) => {
  test.slow();
  await page.goto("/fantasy/trends?season=2026&round=12");
  expect(await page.locator("tbody tr[data-player]").count()).toBeGreaterThan(5);
  // In-season boards are ranked by the model's lasting impact (fluoro is the model's voice).
  await expect(page.getByRole("columnheader", { name: "Lasting impact" })).toBeVisible();
  await expect(page.locator("table .bg-marker").first()).toBeVisible();
  await expect(async () => {
    await page.getByRole("link", { name: "Role", exact: true }).click();
    await expect(page).toHaveURL(/view=role/, { timeout: 1500 });
  }).toPass();
  await page.getByRole("link", { name: "Falling" }).click();
  await expect(page).toHaveURL(/direction=down/);
  expect(await page.locator("tbody tr[data-player]").count()).toBeGreaterThan(0);
});

test("phones: the name is pinned with its positions under it; Driver and Lasting impact are on the first screen", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await page.goto("/fantasy/trends?season=2026&round=12");
  const width = page.viewportSize()!.width;
  await expect(page.locator("[data-phone-positions]").first()).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Positions" })).toBeHidden();
  for (const name of ["Player", "Driver", "Lasting impact"]) {
    const box = (await page.getByRole("columnheader", { name }).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
});

test("a player's name opens his panel on Rankings", async ({ page }) => {
  await page.goto("/fantasy/trends?season=2026&round=12");
  const link = page.locator("tbody tr[data-player] th a").first();
  await link.click();
  await expect(page).toHaveURL(/\/fantasy\?season=2026&round=12&player=/);
});

test("an early-season round lists players from their 3rd game", async ({ page }) => {
  await page.goto("/fantasy/trends?season=2026&round=4");
  expect(await page.locator("tbody tr[data-player]").count()).toBeGreaterThan(0);
  await expect(page.getByText(/most meaningful once players have about 8 games/)).toBeVisible();
});
