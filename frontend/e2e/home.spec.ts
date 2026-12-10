import { expect, test } from "@playwright/test";

// Needs the API running with the real database (fixtures 2022-2027 and predictions loaded).

test("home shows the current round's tips", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^(Opening Round|Round \d+|.*Finals?) · \d{4}/);
  await expect(page.getByRole("article").first()).toBeVisible();
  await expect(page.getByRole("region", { name: /season · (backtest|live tips)/ })).toBeVisible();
});

test("2027 Round 1: nine games, opening with Sydney v Geelong", async ({ page }) => {
  await page.goto("/?season=2027&round=1");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Round 1 · 2027");
  await expect(page.getByRole("article")).toHaveCount(9);
  await expect(page.getByRole("article", { name: "Sydney Swans v Geelong Cats" })).toContainText("SYD 62%");
});

test("a backtest round shows results", async ({ page }) => {
  await page.goto("/?season=2026&round=29");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Grand Final · 2026");
  await expect(page.getByRole("article")).toContainText("BRI won 96–89");
  await expect(page.getByRole("article")).toContainText("Correct tip: Brisbane Lions");
  await expect(page.locator("p", { hasText: "tips correct this round" })).toContainText("1/1"); // the round score
});

test("a game's working opens on demand", async ({ page }) => {
  await page.goto("/?season=2027&round=1");

  const row = page.getByRole("article", { name: "Sydney Swans v Geelong Cats" });
  await row.getByRole("button", { name: "Working" }).click();
  await expect(row.getByText("Gap 82 Elo points to Sydney")).toBeVisible();
});

test("choosing a round in the picker navigates to it", async ({ page }) => {
  await page.goto("/?season=2027&round=1");

  await page.getByRole("combobox", { name: "Round" }).selectOption({ label: "Round 2" });

  await expect(page).toHaveURL(/season=2027&round=2/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Round 2 · 2027");
});

test("an unknown round gets a friendly message", async ({ page }) => {
  await page.goto("/?season=2027&round=99");

  await expect(page.getByRole("heading", { name: "No tips for that round" })).toBeVisible();
});

test("about explains how accuracy is measured", async ({ page }) => {
  await page.goto("/about");

  await expect(page.getByRole("heading", { level: 1, name: "About the model" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How we measure" })).toBeVisible();
});

test("colour mode: forcing dark survives a reload", async ({ page }) => {
  await page.goto("/about");

  await page.getByRole("radio", { name: "Dark" }).check();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
});

for (const [label, path, title] of [
  ["Brownlow", "/brownlow", "Brownlow predictor"],
  ["Fantasy", "/fantasy", "Fantasy scores"],
]) {
  test(`${label} is in the menu and shows a coming soon page`, async ({ page }) => {
    await page.goto("/about");

    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label }).click();

    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText("Coming soon", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
  });
}

test("ladder: 2027 with 18 clubs and projections", async ({ page }) => {
  await page.goto("/ladder");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ladder · 2027");
  await expect(page.locator("tr[data-club]")).toHaveCount(18);
  await expect(page.getByRole("columnheader", { name: "Finals" })).toBeVisible();
  await expect(page.getByText("Finals line")).toBeAttached();
});

test("ladder: choosing 2025 shows its final ladder", async ({ page }) => {
  await page.goto("/ladder");

  await page.getByRole("combobox", { name: "Season" }).selectOption("2025");

  await expect(page).toHaveURL(/\/ladder\?season=2025/);
  await expect(page.getByText("Final ladder", { exact: true })).toBeVisible();
  const rows = page.locator("tr[data-club]");
  const top8 = [
    ["Adelaide", "72"], ["Geelong", "68"], ["Brisbane Lions", "66"], ["Collingwood", "64"],
    ["GWS", "64"], ["Fremantle", "64"], ["Gold Coast", "60"], ["Hawthorn", "60"],
  ];
  for (const [i, [club, points]] of top8.entries()) {
    await expect(rows.nth(i)).toHaveAttribute("data-club", club);
    await expect(rows.nth(i).locator("td.cond").first()).toHaveText(points);
  }
  await expect(page.getByRole("columnheader", { name: "Finals" })).toHaveCount(0);
});

test("ladder: the menu link opens it", async ({ page }) => {
  await page.goto("/about");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Ladder" }).click();

  await expect(page).toHaveURL("/ladder");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Ladder", exact: true }))
    .toHaveAttribute("aria-current", "page");
});
