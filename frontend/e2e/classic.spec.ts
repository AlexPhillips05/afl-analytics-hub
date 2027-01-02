import { expect, test } from "@playwright/test";

import { openFantasyNav } from "./fantasy-nav";

// Needs the API running with the real database (Classic prices and the season projection).
const BUSY = { timeout: 20_000 };
const sideways = () => document.documentElement.scrollWidth - window.innerWidth;

test("the sub-nav reaches Classic and its switch reaches Prices; heads sort, positions filter, no sideways scroll", async ({ page }) => {
  await page.goto("/fantasy");
  await (await openFantasyNav(page)).getByRole("link", { name: "Classic", exact: true }).click();
  await expect(page).toHaveURL(/\/fantasy\/classic$/, BUSY);
  const views = page.getByRole("navigation", { name: "Classic views" });
  await expect(views.getByRole("link", { name: "Squad" })).toHaveAttribute("aria-current", "page", BUSY);
  await views.getByRole("link", { name: "Prices" }).click();
  await expect(page).toHaveURL(/\/fantasy\/classic\/prices$/, BUSY);
  await expect(views.getByRole("link", { name: "Prices" })).toHaveAttribute("aria-current", "page", BUSY);
  await expect(page.locator("tr[data-player]")).toHaveCount(200, BUSY);
  await expect(page.getByRole("columnheader", { name: "Price", exact: true })).toHaveAttribute("aria-sort", "descending");
  await expect(page.locator("tr[data-player] td").filter({ hasText: "$" }).first()).toHaveText(/^\$1\.\d{3}m$/);
  await page.getByRole("link", { name: "Proj avg", exact: true }).click();
  await expect(page).toHaveURL(/sort=avg/, BUSY);
  await page.getByRole("link", { name: "RUC", exact: true }).click();
  await expect(page).toHaveURL(/pos=RUC.*sort=avg/, BUSY);
  const rows = page.locator("tr[data-player]");
  await expect(rows.filter({ hasNotText: "RUC" })).toHaveCount(0, BUSY);
  for (const width of [320, 390, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(sideways), `${width}px`).toBeLessThanOrEqual(0);
  }
});

test("the export is the board as filtered", async ({ request }) => {
  const [head, ...rows] = (await (await request.get("/fantasy/classic/prices/export?pos=RUC")).text()).trim().split("\r\n");
  expect(head).toContain("player,team,positions,price,priced_at");
  expect(head).toContain("owned");
  expect(head).not.toContain("status");
  expect(rows.length).toBeGreaterThan(20);
  expect(rows.filter((r) => !r.split(",")[2].includes("RUC"))).toEqual([]);
});
