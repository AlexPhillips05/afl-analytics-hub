import { expect, test } from "@playwright/test";

import { openFantasyNav } from "./fantasy-nav";

// Needs the API running with the real database (player_matches with fantasy points and role stats, 2021 onward).

test("the sub-nav reaches Fantasy data; it opens on fantasy points for all clubs, as counts", async ({ page }) => {
  await page.goto("/fantasy");
  await (await openFantasyNav(page)).getByRole("link", { name: "Fantasy data" }).click();
  await expect(page).toHaveURL(/\/fantasy\/data/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Fantasy points · All clubs");
  await expect(page.getByRole("link", { name: "Count" })).toHaveAttribute("aria-current", "true");
  await expect(page.locator("tbody tr[data-player]")).toHaveCount(200);   // All clubs: the first 200
  await page.getByRole("link", { name: /^Show 200 more/ }).click();
  await expect(page).toHaveURL(/limit=400/, { timeout: 20_000 });   // the dev server takes ~6 s to draw 400 rows
  await expect(page.locator("tbody tr[data-player]")).toHaveCount(400);
  await expect(page.getByRole("list", { name: "Key to the grid" })).toContainText("Shaded by score");
});

test("the old /fantasy/roles address redirects, keeping its settings", async ({ page }) => {
  await page.goto("/fantasy/roles?season=2026&stat=ruck");
  await expect(page).toHaveURL(/\/fantasy\/data\?season=2026&stat=ruck$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ruck contests");
});

test("the stat select, club filter, Count switch and sort change the URL", async ({ page }) => {
  test.slow();
  await page.goto("/fantasy/data?season=2026&stat=cba");
  // A choice made before the dev server's page has hydrated is lost (no change handler yet), so retry until the URL takes it.
  await expect(async () => {
    await page.getByLabel("Club").selectOption("Footscray");
    await expect(page).toHaveURL(/team=Footscray/, { timeout: 2000 });
  }).toPass();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Western Bulldogs");
  const rows = await page.locator("tbody tr[data-player]").count();
  expect(rows).toBeGreaterThan(3);
  expect(rows).toBeLessThan(25);
  await page.getByRole("link", { name: "Count" }).click();
  await expect(page).toHaveURL(/show=count/);
  await page.getByLabel("Stat").selectOption("kickins");
  await expect(page).toHaveURL(/stat=kickins/);
  await expect(page.getByRole("columnheader", { name: /PO%/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Count" })).toHaveAttribute("aria-current", "true");   // kick-ins default to Count
  await expect(page.locator("tbody td[aria-label*='played on'] [data-pair]").first()).toBeVisible();   // kick-ins over play-ons
  await page.getByRole("link", { name: "Share" }).click();
  await expect(page).toHaveURL(/stat=kickins.*show=share/);
  await page.getByLabel("Stat").selectOption("ruck");
  await expect(page).toHaveURL(/stat=ruck/);
  await page.getByRole("link", { name: /^Gms/ }).click();
  await expect(page).toHaveURL(/sort=games/);
});

test("search narrows the grid", async ({ page }) => {
  await page.goto("/fantasy/data?season=2026");
  const box = page.getByRole("searchbox", { name: "Search players" });
  // Typing before the dev server's page has hydrated is lost (the controlled input resets), so retry until the URL takes it.
  await expect(async () => {
    await box.fill("daicos");
    await expect(page).toHaveURL(/q=daicos/, { timeout: 2000 });
  }).toPass();
  await expect(page.locator("tbody tr[data-player]")).not.toHaveCount(0);
  // Retrying form of "every row's name contains daicos" (the grid re-renders after the URL changes).
  await expect(page.locator("tbody th[scope=row]").filter({ hasNotText: /daicos/i })).toHaveCount(0);
  for (const name of await page.locator("tbody th[scope=row]").allInnerTexts()) expect(name.toLowerCase()).toContain("daicos");
});

test("phones: the grid scrolls sideways with the name pinned", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await page.goto("/fantasy/data?season=2026");
  const name = page.locator("tbody th[scope=row]").first();
  await expect(name).toBeVisible(); // the page is streamed: a row is in the page, hidden, just before it shows
  const before = (await name.boundingBox())!.x;
  const box = page.locator("div.overflow-x-auto:not([data-top-scrollbar])").first();
  await box.evaluate((el) => el.scrollBy(400, 0));
  expect(await box.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  expect((await name.boundingBox())!.x).toBe(before);
});

test("defence vs position: a summary of 18 clubs that fits the screen, and one position round by round", async ({ page }) => {
  await page.goto("/fantasy/data?season=2026&stat=dvp");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Defence vs position · 2026");
  const rows = page.locator("tbody tr[data-club]");
  await expect(rows).toHaveCount(18);
  await page.getByRole("table").getByRole("link", { name: "MID" }).click();
  await expect(page).toHaveURL(/sort=mid/);
  await expect(rows.first().locator("td").nth(2)).toContainText("1st");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("group", { name: "Position" }).getByRole("link", { name: "RUC" }).click();
  await expect(page).toHaveURL(/stat=dvp&pos=RUC$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Defence vs position · RUC · 2026");
  await expect(page.getByRole("columnheader", { name: "R24" })).toBeAttached();
  await expect(rows).toHaveCount(18);
  await expect(rows.first().locator("td[aria-label*=' v ']").first()).toBeAttached();
});
