import { expect, test } from "@playwright/test";

// Needs the API running with the real database (2026 Brownlow backtest counted; Nick Daicos has a played cell in round 16).

const daicosRow = (page: import("@playwright/test").Page) =>
  page.locator("tbody tr", { hasText: "Nick Daicos" }).first();

test("the count sheet opens with a backtest season and Nick Daicos", async ({ page }) => {
  await page.goto("/brownlow?season=2026");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Brownlow · 2026");
  await expect(page.getByText("BACKTEST", { exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
  await expect(daicosRow(page)).toBeVisible();
});

test("choosing a round updates the URL and the AFTER label", async ({ page, isMobile }) => {
  await page.goto("/brownlow?season=2026");

  if (isMobile) {
    await page.getByRole("combobox", { name: "After round" }).selectOption({ label: "Round 10" });
  } else {
    await page.getByRole("link", { name: "After round 10" }).click();
  }

  await expect(page).toHaveURL(/season=2026&round=10/);
  await expect(page.getByText("After R10", { exact: true })).toBeAttached();
});

test("a played cell opens that game in the games list", async ({ page }) => {
  await page.goto("/brownlow?season=2026");

  await daicosRow(page).locator('td[data-round="16"] a').click();

  await expect(page).toHaveURL(/#game-CD_M20260141603$/);
  await expect(page.locator("#game-CD_M20260141603")).toBeInViewport();
});

test("the leader's win chance is in the first viewport, phones included", async ({ page }) => {
  await page.goto("/brownlow?season=2026&round=16");

  const chip = page.locator("[data-leader]").filter({ visible: true });
  await expect(chip).toBeInViewport({ ratio: 1 });
});

test("the games list shows each game's tip as sized fields", async ({ page }) => {
  await page.goto("/brownlow?season=2026&round=16");

  const game = page.locator("#game-CD_M20260141603");
  await expect(game.getByRole("img", { name: /%, .*%$/ })).toBeVisible();
});

test("about: the Brownlow page explains the model", async ({ page }) => {
  await page.goto("/about/brownlow");

  await expect(page.getByRole("heading", { level: 1, name: "About the Brownlow predictor" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How each game's votes are estimated" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How the rest of the season is projected" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How it was tested" })).toBeVisible();
  await page.getByRole("link", { name: "Back to the Brownlow count" }).click();
  await expect(page).toHaveURL(/\/brownlow$/);
});

test("clicking the Win heading sorts the sheet and keeps it in the URL", async ({ page }) => {
  await page.goto("/brownlow?season=2026");

  const win = page.getByRole("link", { name: "Sort by win" }).filter({ visible: true });
  await win.click();

  await expect(page).toHaveURL(/sort=win&dir=desc/);
  await expect(page.getByRole("link", { name: "Sort by win, largest first" }).filter({ visible: true })).toBeVisible();
});

test("the sheet opens on 25 players, and Show more draws the rest and keeps them in the URL", async ({ page }) => {
  await page.goto("/brownlow?season=2026");
  const rows = page.locator("tbody tr[data-player]");
  await expect(rows).toHaveCount(25);
  await page.getByRole("link", { name: "Show 25 more players" }).click();
  await expect(rows).toHaveCount(50);
  await expect(page).toHaveURL(/limit=50/);
  await expect(page.getByRole("link", { name: /more players/ })).toHaveCount(0);
});

test("the sheet doesn't move once drawn: a click in the first moment lands on what was pressed", async ({ page, isMobile }) => {
  test.skip(isMobile, "the round buttons are for wide screens");
  await page.addInitScript(() => {
    const seen = new Set<number>();
    (window as unknown as { tops: Set<number> }).tops = seen;
    const watch = () => {
      // Its place in the page, so scrolling doesn't count.
      const top = document.querySelector('a[aria-label="After round 10"]')?.getBoundingClientRect().top;
      if (top) seen.add(Math.round(top + window.scrollY));
      requestAnimationFrame(watch);
    };
    watch();
  });
  await page.goto("/brownlow?season=2026");
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => [...(window as unknown as { tops: Set<number> }).tops])).toHaveLength(1);
});

test("a link to a game opens at that game", async ({ page }) => {
  await page.goto("/brownlow?season=2026&round=24&games=16#game-CD_M20260141603");
  await expect(page.locator("#game-CD_M20260141603")).toBeInViewport();
});
