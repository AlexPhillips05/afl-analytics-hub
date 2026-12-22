import { expect, test, type Page } from "@playwright/test";

// Needs the API running with the real database (2027 live pre-season board, backtest seasons 2022-2026).

const firstRowName = async (page: Page) =>
  (await page.locator("tbody tr[data-player]").first().getAttribute("data-player")) ?? "";

test("the board loads with player rows and at least one tier rule", async ({ page }) => {
  await page.goto("/fantasy");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Fantasy");
  await expect(page.getByRole("table")).toBeVisible();
  expect(await page.locator("tbody tr[data-player]").count()).toBeGreaterThan(10);
  expect(await page.locator("[data-tier]").count()).toBeGreaterThanOrEqual(1);
});

test("the position filter and sort update the URL and the first row", async ({ page }) => {
  test.slow(); // the dev server compiles and renders ~800 rows per view
  await page.goto("/fantasy");
  const allFirst = await firstRowName(page);

  // The dev server can still be hydrating on the first click, so click again until the URL moves.
  await expect(async () => {
    await page.getByRole("link", { name: "RUC", exact: true }).click();
    await expect(page).toHaveURL(/position=RUC/, { timeout: 1500 });
  }).toPass();
  await expect.poll(() => firstRowName(page)).not.toBe(allFirst);
  const rucFirst = await firstRowName(page);

  await page.getByRole("combobox", { name: "Sort" }).selectOption("total");
  await expect(page).toHaveURL(/sort=total/);
  await expect(page).toHaveURL(/position=RUC/);
  await expect(page.locator("thead th[aria-sort]")).toHaveText("Total▼");
  expect(rucFirst).not.toBe("");
});

test("a player's name opens the panel and Escape closes it, returning focus", async ({ page }) => {
  test.slow();
  await page.goto("/fantasy");
  const row = page.locator("tbody tr[data-player]").first();
  const link = row.locator("a[data-player-link]");
  const id = await link.getAttribute("data-player-link");

  await expect(async () => {
    await link.click();
    await expect(page).toHaveURL(/player=/, { timeout: 1500 });
  }).toPass();
  const panel = page.locator("section[id^='fantasy-player-']");
  await expect(panel).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/player=/);
  await expect(panel).toHaveCount(0);
  await expect(page.locator(`[data-player-link="${id}"]`)).toBeFocused();
});

test("This round loads at least one fixture block", async ({ page }) => {
  await page.goto("/fantasy?view=round");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Fantasy");
  await expect(page.getByRole("heading", { name: / players$/ })).toBeVisible();
  await expect(page.locator("tbody tr[data-player]").first()).toBeVisible();
  // By game: one block per fixture.
  await page.getByRole("link", { name: "By game" }).click();
  await expect(page.locator("article[aria-label*=' v ']").first()).toBeVisible();
});

test("phones: the player name stays pinned when the table scrolls sideways, with no page overflow", async ({
  page, isMobile,
}) => {
  test.skip(!isMobile, "phone only");
  await page.goto("/fantasy");
  const link = page.locator("tbody tr[data-player] th a").first();
  await expect(link).toBeVisible();
  await link.scrollIntoViewIfNeeded(); // the draft switch above the board can push the first row below the fold
  const before = await link.boundingBox();
  // Positions and the average sit beside the pinned name before any sideways scroll.
  for (const index of [1, 2]) { // Pos, then Avg (a sort link, so it has no accessible name of its own)
    const head = (await page.locator("table:visible thead th").nth(index).boundingBox())!;
    expect(head.x + head.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  }

  await page.locator("table:visible").evaluate((t) => {
    const box = t.parentElement as HTMLElement;
    box.scrollLeft = box.scrollWidth;
  });
  await expect.poll(() => page.locator("table:visible").evaluate((t) => (t.parentElement as HTMLElement).scrollLeft))
    .toBeGreaterThan(0);

  await expect(link).toBeInViewport({ ratio: 1 });
  const after = await link.boundingBox();
  expect(Math.abs((after?.x ?? 0) - (before?.x ?? 0))).toBeLessThan(2);
  // Nothing scrolled shows in the 16px strip left of the pinned cell: the pinned cell covers it.
  const y = (after?.y ?? 0) + (after?.height ?? 0) / 2;
  expect(await page.evaluate((y) => document.elementFromPoint(8, y)?.closest("th")?.getAttribute("scope") ?? null, y))
    .toBe("row");

  const { scroll, width } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth, width: window.innerWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(width);
});

test("about: the Fantasy page loads", async ({ page }) => {
  await page.goto("/about/fantasy");

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/fantasy/i);
});
