import { type APIRequestContext, expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

import { parseCsv } from "../lib/draft/csv";

// Needs the API running with the real database (2027 live pre-season board).

const names = (page: Page) =>
  page.locator("tbody tr[data-player]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-player") ?? ""));

// On phones the draft bar's secondary controls fold into "Draft settings": open it when it is there.
async function openDraftSettings(page: Page) {
  const more = page.getByRole("button", { name: "Draft settings" });
  if (await more.isVisible() && (await more.getAttribute("aria-expanded")) !== "true") await more.click();
}

// Your rankings, built from the live board: the top 30 +5 on average, plus one name that matches nobody.
async function rankingsCsv(request: APIRequestContext): Promise<Buffer> {
  const res = await request.get("/fantasy/export");
  expect(res.ok()).toBe(true);
  const [head, ...body] = parseCsv(await res.text());
  const [p, t, a] = ["player", "team", "avg"].map((h) => head.indexOf(h));
  const lines = body.slice(0, 30).map((r) => `"${r[p].replace(/"/g, '""')}","${r[t]}",${Number(r[a]) + 5}`);
  return Buffer.from(["player,team,avg", ...lines, "Nobody Atall,Carlton,50"].join("\n"));
}

test.beforeEach(async ({ page }) => {
  test.slow(); // the dev server compiles and renders the whole pool
  await page.goto("/fantasy?draft=1&sort=vorp");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // A click before hydration does nothing: retry until the chooser goes away.
  await expect(async () => {
    await page.getByRole("button", { name: "Model rankings" }).click({ timeout: 2000 });
    await expect(page.getByRole("button", { name: "Model rankings" })).toHaveCount(0, { timeout: 2000 });
  }).toPass();
});

test("Taken drops a player, VORP re-ranks, and marks survive a reload", async ({ page }) => {
  const first = (await names(page))[0];
  await page.getByRole("button", { name: `Taken: ${first}` }).click();
  await expect.poll(async () => (await names(page)).includes(first)).toBe(false);
  await page.reload();
  await expect(page.getByText("Loading your draft…")).toHaveCount(0);
  await expect.poll(async () => (await names(page)).length).toBeGreaterThan(0);
  await expect.poll(async () => (await names(page)).includes(first)).toBe(false);
  await openDraftSettings(page);
  await page.getByRole("button", { name: "Show taken (1)" }).click();
  await expect(page.locator(`tr[data-player="${first}"]`)).toHaveAttribute("data-status", "taken");
});

test("Draft fills My team and tags the best player for an open slot", async ({ page }) => {
  const first = (await names(page))[0];
  await page.getByRole("button", { name: `Draft: ${first}` }).click();
  const team = page.getByRole("complementary", { name: "My team" });
  await expect(team).toContainText("1 of");
  // On phones the slot list is collapsed until Show is pressed.
  const show = team.getByRole("button", { name: "Show" });
  if (await show.isVisible()) await show.click();
  await expect(team).toContainText(first);
  await expect(page.locator("[data-tag]").first()).toBeVisible();
});

test("import your rankings and export the board", async ({ page, request }) => {
  await openDraftSettings(page);
  await page.getByRole("button", { name: "Import CSV", exact: true }).click();
  await page.getByLabel("Rankings file (CSV)").setInputFiles({ name: "rankings.csv", mimeType: "text/csv", buffer: await rankingsCsv(request) });
  await expect(page.getByRole("status").filter({ hasText: "matched" })).toContainText("1 need a look");
  await page.getByRole("button", { name: "Use these rankings" }).click();
  await expect(page.getByRole("button", { name: "Imported", exact: true })).toHaveAttribute("aria-pressed", "true");
  await openDraftSettings(page);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/-yours\.csv$/);
  const text = readFileSync(await file.path(), "utf8");
  expect(text.split("\r\n")[0]).toBe("rank,player,team,positions,avg,last_avg,chance_100,games,total,vorp,tier,status");
});

test("Export CSV outside draft mode downloads the board", async ({ page }) => {
  await page.goto("/fantasy?position=RUC");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/^behind-the-posts-fantasy-\d{4}-/);
});
