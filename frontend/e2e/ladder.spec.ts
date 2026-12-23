import { expect, test } from "@playwright/test";

// Needs the API running with the real database (a fixtured season with a stored projection).

const heads = (page: import("@playwright/test").Page) =>
  page.locator("thead th").allInnerTexts().then((t) => t.map((s) => s.replace(/[▼▲]/g, "").trim()));

test("projected columns sit after points and percentage", async ({ page }) => {
  await page.goto("/ladder");
  const names = await heads(page);
  const at = (n: string) => names.findIndex((h) => h.toUpperCase().startsWith(n.toUpperCase())); // headings are uppercased by CSS
  expect(at("Pts")).toBeLessThan(at("%"));
  expect(at("%")).toBeLessThan(at("Proj Pts"));
  expect(at("Proj Pts")).toBeLessThan(at("Proj %"));
  expect(at("Proj %")).toBeLessThan(at("Proj W"));
  expect(at("Proj W")).toBeLessThan(at("Rating"));
  expect(at("Rating")).toBeLessThan(at("Finals"));
  await expect(page.getByText("Finals line")).toBeVisible();
});

test("a heading sorts the table and keeps the sort in the URL", async ({ page }) => {
  await page.goto("/ladder");
  await page.getByRole("columnheader", { name: "Finals" }).getByRole("link").click();
  await expect(page).toHaveURL(/sort=finals&dir=desc/);
  await expect(page.getByRole("columnheader", { name: "Finals" })).toHaveAttribute("aria-sort", "descending");
  await expect(page.getByText("Finals line")).toHaveCount(0);
  const chances = await page.locator("tbody tr[data-club]").evaluateAll((rows) =>
    rows.map((r) => Number((r.querySelectorAll("td")[6]?.textContent ?? "0").replace(/[^\d.]/g, ""))));   // td 6: Finals (Pts, %, Proj Pts, Proj %, Proj W, Rating, Finals)
  expect(chances).toEqual([...chances].sort((a, b) => b - a));
});

test("a past season replays round by round with the finish beside it", async ({ page }) => {
  await page.goto("/ladder?season=2024&round=10");
  await expect(page.getByText("After R10")).toBeVisible();
  await expect(page.getByText(/^Reconstructed: past projections use ratings frozen/)).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Finished" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Finals" })).toBeVisible();
  await expect(page.getByText(/Projected from/)).toHaveCount(0);
  // nth(-5) is P: the row ends with P, W, L, D and a spacer cell.
  const played = Number(await page.locator("tbody tr[data-club]").first().locator("td").nth(-5).innerText());
  expect(played).toBeGreaterThanOrEqual(9);
  expect(played).toBeLessThanOrEqual(11);
});

test("the round select's last entry goes back to the final ladder", async ({ page }) => {
  await page.goto("/ladder?season=2026&round=10");
  await page.getByRole("combobox", { name: "After round" }).selectOption({ label: "Round 24 (final ladder)" });
  await expect(page).toHaveURL(/\/ladder\?season=2026$/);
  await expect(page.getByText("Final ladder", { exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Finished" })).toHaveCount(0);
});
