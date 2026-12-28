import { expect, test } from "@playwright/test";

import { openFantasyNav } from "./fantasy-nav";

// Needs the API running with the real database (player_matches, 2025 and 2026).
const BUSY = { timeout: 20_000 };
const BUTTERS = "/fantasy/with-without?player=CD_I1006121";
const sideways = () => document.documentElement.scrollWidth - window.innerWidth;

test("the sub-nav reaches With / without, which asks for a club, then a player", async ({ page }) => {
  await page.goto("/fantasy");
  await (await openFantasyNav(page)).getByRole("link", { name: "With / without" }).click();
  await expect(page).toHaveURL(/\/fantasy\/with-without$/, BUSY);
  await expect(page.getByText("Choose a missing player")).toBeVisible();
  await expect(page.locator("tr[data-player]")).toHaveCount(0);
  await expect(async () => {
    await page.getByLabel(/^Club/).selectOption({ label: "Port Adelaide" });
    await expect(page).toHaveURL(/club=Port\+Adelaide/, { timeout: 2000 });
  }).toPass();
  await page.getByLabel("Missing player").selectOption({ label: "Zak Butters (now WBD)" }, BUSY);
  await expect(page).toHaveURL(/with-without\?player=CD_I1006121$/, BUSY);
  await expect(page.getByRole("heading", { level: 2 })).toContainText("Who benefits when Zak Butters is out", BUSY);
  await expect(page.locator("tr[data-player]").first()).toBeVisible();
});

test("every Fantasy page is in view in the sub-nav, from a small phone to a laptop", async ({ page }) => {
  await page.goto(BUTTERS);
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const nav = await openFantasyNav(page);
    await expect(nav.getByRole("link")).toHaveCount(7);
    expect(await nav.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(sideways)).toBeLessThanOrEqual(0);
  }
});

test("Burgoyne took Butters's centre bounces; his row opens the games", async ({ page }) => {
  await page.goto(BUTTERS);
  const row = page.locator("tr[data-player]").filter({ hasText: "Jase Burgoyne" });
  await expect(row).toContainText("5% → 51%", BUSY);
  await expect(page.getByRole("heading", { level: 2 })).toContainText("Now WBD");
  await expect(page.getByText("counting those since he moved to Western Bulldogs")).toBeVisible();
  await expect(async () => {
    await row.getByRole("button").click();
    await expect(row.getByRole("button")).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
  }).toPass();
  await expect(page.getByRole("table", { name: /games without Zak Butters/ })).toContainText(/2026 R24 v (ESS)?Essendon/);
  expect(await page.evaluate(sideways)).toBeLessThanOrEqual(0);
});

test("the view, look back and search are URLs", async ({ page }) => {
  await page.goto(BUTTERS);
  await page.getByRole("link", { name: "One player" }).click();
  await expect(page).toHaveURL(/view=player&player=CD_I1006121/, BUSY);
  await expect(page.getByRole("heading", { level: 2 })).toContainText("Zak Butters without each teammate", BUSY);
  await expect(async () => {
    await page.getByLabel("Look back").selectOption("all");
    await expect(page).toHaveURL(/back=all/, { timeout: 2000 });
  }).toPass();
  await page.getByLabel("Search players").fill("briggs");
  await page.getByRole("link", { name: "Kieren Briggs (GWS)" }).click(BUSY);
  await expect(page.getByRole("heading", { level: 2 })).toContainText("Kieren Briggs without each teammate", BUSY);
  await expect(page).not.toHaveURL(/q=/);
});

test("a player who missed the whole season isn't called durable", async ({ page }) => {
  await page.goto("/fantasy/with-without?player=CD_I1012013&back=1");
  await expect(page.getByText("Nic Martin didn’t play a full game in 2026")).toBeVisible(BUSY);
  await expect(page.getByText("hardly missed")).toHaveCount(0);
});

test("a player who isn't there gets a way back", async ({ page }) => {
  await page.goto("/fantasy/with-without?player=nobody");
  await expect(page.getByText("No games for that player")).toBeVisible();
});
