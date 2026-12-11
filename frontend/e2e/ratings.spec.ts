import { expect, test } from "@playwright/test";

// Needs the API running with the real database (Elo history 2000-2026 and predict_round.py run).

test("ratings open on the latest season with every club picked", async ({ page }) => {
  await page.goto("/ratings");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Ratings · \d{4}$/);
  await expect(page.getByRole("img", { name: /^Ratings by round/ })).toBeVisible();
  await expect(page.locator('button[aria-pressed="true"]')).toHaveCount(18);
  await expect(page.locator('path[data-selected="true"]')).toHaveCount(18);
});

test("tapping a club in the list removes its line, and again brings it back", async ({ page }) => {
  await page.goto("/ratings?season=2026");
  const first = page.locator("button[data-club]").first();

  await first.click();
  await expect(page.locator('button[aria-pressed="true"]')).toHaveCount(17);
  await expect(page.locator('path[data-selected="true"]')).toHaveCount(17);
  await first.click();
  await expect(page.locator('path[data-selected="true"]')).toHaveCount(18);
});

test("the Elo switch relabels the list", async ({ page }) => {
  await page.goto("/ratings?season=2026");
  await expect(page.locator("button[data-club]").first()).toContainText(/[+−]\d+\.\d/);

  await page.getByRole("radio", { name: "Elo" }).check();

  await expect(page.locator("button[data-club]").first()).toContainText(/1[0-9]{3}(?!\d)/);
  await expect(page.locator("button[data-club]").first()).not.toContainText(/[+−]\d+\.\d/);
});

test("2000 has sixteen clubs", async ({ page }) => {
  await page.goto("/ratings?season=2000");

  await expect(page.locator("button[data-club]")).toHaveCount(16);
});

test("an unknown season gets a friendly message", async ({ page }) => {
  await page.goto("/ratings?season=1990");

  await expect(page.getByRole("heading", { name: "No ratings for that season" })).toBeVisible();
});

test("the ladder shows each club's rating", async ({ page }) => {
  await page.goto("/ladder?season=2026");

  await expect(page.getByRole("columnheader", { name: "Rating" })).toBeVisible();
  await expect(page.locator("tr[data-club]").first()).toContainText(/[+−]\d+\.\d/);
});
