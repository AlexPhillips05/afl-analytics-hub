import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

import { parseCsv } from "../lib/draft/csv";

// Needs the API running with the real database (2027 live pre-season board).
const order = (page: Page) =>
  page.locator("tbody tr[data-player]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-player") ?? ""));
const row = (page: Page, id: string) => page.locator(`tr[data-player="${id}"]`);

test.beforeEach(async ({ page }) => {
  test.slow(); // the dev server compiles and renders the whole pool
  await page.goto("/fantasy/list");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator("tbody tr[data-player]").first()).toBeVisible();
});

test("typed rank moves a player and survives a reload", async ({ page }) => {
  const before = await order(page);
  const rank = row(page, before[2]).getByRole("spinbutton");
  await rank.fill("1");
  await rank.press("Enter");
  await expect.poll(() => order(page).then((o) => o[0])).toBe(before[2]);
  await page.reload();
  await expect.poll(() => order(page).then((o) => o.slice(0, 3))).toEqual([before[2], before[0], before[1]]);
});

test("drag moves a player (mouse on desktop, press-and-hold on phones)", async ({ page, isMobile }) => {
  const before = await order(page);
  const source = row(page, before[0]);
  const target = row(page, before[3]);
  // The row only takes touch once hydrated and the coarse pointer is detected (it gains select-none).
  if (isMobile) await expect(source).toHaveClass(/select-none/);
  // Centre the source, so the drop target sits clear of the screen edge (dnd-kit auto-scrolls the page near it, and a
  // phone's first rows now start low enough on the first screen for that to happen).
  await source.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const s = (await source.boundingBox())!;
  const t = (await target.boundingBox())!;
  if (isMobile) {
    const cdp = await page.context().newCDPSession(page);
    const point = (x: number, y: number) => [{ x, y }];
    const nameBox = (await source.locator("th[scope=row]").boundingBox())!;
    const x = nameBox.x + Math.min(nameBox.width / 2, 100);
    const y0 = s.y + s.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(x, y0) });
    await page.waitForTimeout(400);
    for (let i = 1; i <= 12; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(x, y0 + ((t.y + t.height / 2 - y0) * i) / 12) });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await source.getByRole("button", { name: /^Move / }).hover();
    await page.mouse.down();
    await page.mouse.move(t.x + 20, t.y + t.height / 2, { steps: 12 });
    await page.mouse.up();
  }
  await expect.poll(() => order(page).then((o) => o.indexOf(before[0]))).toBe(3);
  await page.reload();
  await expect.poll(() => order(page).then((o) => o.indexOf(before[0]))).toBe(3);
});

test("keyboard drag", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard on desktop only");
  const before = await order(page);
  const handle = row(page, before[0]).getByRole("button", { name: /^Move / });
  await handle.focus();
  // dnd-kit's live region announces each step; wait for it instead of sleeping.
  const live = page.locator('[id^="DndLiveRegion"]');
  await page.keyboard.press("Space");
  await expect(live).toContainText(/Picked up|is over/);
  for (let i = 0; i < 2; i++) {
    const prev = (await live.textContent()) ?? "";
    await page.keyboard.press("ArrowDown");
    await expect(live).not.toHaveText(prev);
  }
  await page.keyboard.press("Space");
  await expect(live).toContainText("moved to");
  await expect.poll(() => order(page).then((o) => o.indexOf(before[0]))).toBe(2);
});

const moveToTop = async (page: Page, id: string) => {
  const rank = row(page, id).getByRole("spinbutton");
  await rank.fill("1");
  await rank.press("Enter");
  await expect.poll(() => order(page).then((o) => o[0])).toBe(id);
};
const tierRules = (page: Page) => page.locator("table td[data-tier]").filter({ hasText: "Tier 2" });

/** A player's options on a phone: hold the row, let go without moving. */
async function holdRow(page: Page, id: string) {
  const source = row(page, id);
  await expect(source).toHaveClass(/select-none/);
  await source.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = (await source.locator("th[scope=row]").boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + 100, y: box.y + box.height / 2 }] });
  await page.waitForTimeout(450);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.getByRole("dialog")).toBeVisible();
}
async function addTierAfter(page: Page, id: string, isMobile: boolean) {
  if (isMobile) {
    await holdRow(page, id);
    await page.getByRole("button", { name: "Add tier break below" }).click();
  } else await row(page, id).getByRole("button", { name: /^Add tier break after / }).click();
}

test("hot and cold: marked, saved, and shown in draft mode's My list", async ({ page, isMobile }) => {
  const before = await order(page);
  const name = (await row(page, before[1]).getAttribute("aria-label"))!;
  if (isMobile) {
    await holdRow(page, before[1]);
    await page.getByRole("button", { name: "Hot", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } else {
    await row(page, before[1]).hover();
    await page.getByRole("button", { name: `Hot: ${name}` }).click();
  }
  await expect(row(page, before[1]).getByRole("img", { name: "Marked hot" })).toBeVisible();
  expect(await order(page)).toEqual(before);
  await page.reload();
  await expect(row(page, before[1]).getByRole("img", { name: "Marked hot" })).toBeVisible();
  await page.goto("/fantasy?draft=1");
  await expect(async () => {
    await page.getByRole("button", { name: "My list" }).first().click({ timeout: 2000 });
    await expect(page.getByRole("img", { name: "Marked hot" })).toHaveCount(1, { timeout: 2000 });
  }).toPass();
});

test("phones: the projected average shows without scrolling sideways", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phones only");
  for (const width of [360, 375, 390, 412]) {
    await page.setViewportSize({ width, height: 800 });
    const head = (await page.getByRole("columnheader", { name: "Proj avg" }).boundingBox())!;
    expect(head.x + head.width, `at ${width}px`).toBeLessThanOrEqual(width);
  }
});

test("tier break: add, persist, export, remove", async ({ page, isMobile }) => {
  const before = await order(page);
  await expect(tierRules(page)).toHaveCount(0);
  await addTierAfter(page, before[1], isMobile);
  await expect(tierRules(page)).toHaveCount(1);
  // A fixed Tier 1 head above the first row once there is a break.
  await expect(page.locator("tbody tr").first()).toHaveText("Tier 1");
  await page.reload();
  await expect(tierRules(page)).toHaveCount(1);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
  const [head, a, b, c] = parseCsv(readFileSync((await file.path())!, "utf8"));
  expect(head.slice(0, 6)).toEqual(["rank", "player", "team", "positions", "pos_rank", "tier"]);
  expect([a[5], b[5], c[5]]).toEqual(["1", "1", "2"]);
  await page.getByRole("button", { name: "Remove Tier 2 break" }).click();
  await expect(tierRules(page)).toHaveCount(0);
});

test("My list orders the draft board", async ({ page }) => {
  const before = await order(page);
  const name = (await row(page, before[2]).getAttribute("aria-label"))!;
  await moveToTop(page, before[2]);
  await page.goto("/fantasy?draft=1");
  await expect(async () => {
    await page.getByRole("button", { name: "My list" }).first().click({ timeout: 2000 });
    await expect(page.getByRole("button", { name: "My list" }).first()).toHaveAttribute("aria-pressed", "true", { timeout: 2000 });
  }).toPass();
  await expect.poll(() => order(page).then((o) => o[0])).toBe(name);
});

test("Start from asks before replacing the list", async ({ page, isMobile }) => {
  const before = await order(page);
  // Phones fold Start from (and the ADP toggle) into List settings.
  if (isMobile) await page.getByRole("button", { name: /^List settings/ }).click();
  await moveToTop(page, before[2]);
  const reordered = await order(page);
  const messages: string[] = [];
  const startFromVorp = async (accept: boolean) => {
    page.once("dialog", (d) => { messages.push(d.message()); return accept ? d.accept() : d.dismiss(); });
    await page.getByRole("button", { name: "Start from" }).click();
    await page.getByRole("menuitem", { name: "Model VORP" }).click();
  };
  await startFromVorp(false);
  await expect.poll(() => messages.length).toBe(1);
  expect(messages[0]).toBe("Replace your list? This clears your order and tier breaks.");
  expect(await order(page)).toEqual(reordered);
  await startFromVorp(true);
  await expect.poll(() => order(page).then((o) => o[0])).not.toBe(before[2]);
  const reseeded = await order(page);
  expect(reseeded).not.toEqual(reordered);
  await page.reload();
  await expect.poll(() => order(page)).toEqual(reseeded);
});

test("Import CSV: an exported list comes back, order and tier breaks included", async ({ page, isMobile }) => {
  const before = await order(page);
  await moveToTop(page, before[3]);
  await addTierAfter(page, before[3], isMobile);
  await expect(tierRules(page)).toHaveCount(1);
  const saved = await order(page);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
  const path = (await file.path())!;

  // Lose the list, then bring it back from the file.
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("btp-fantasy-list-2"))
    .forEach((k) => localStorage.removeItem(k)));
  await page.reload();
  await expect.poll(() => order(page)).toEqual(before);
  page.once("dialog", (d) => d.accept());
  await page.locator('input[type="file"]').setInputFiles(path);
  await expect(page.getByText(/^Imported \d+ players from /)).toBeVisible();
  await expect.poll(() => order(page)).toEqual(saved);
  await expect(tierRules(page)).toHaveCount(1);
  await page.reload();
  await expect.poll(() => order(page)).toEqual(saved);
});

test("phones: the pinned columns leave at least a third of the screen for the figures", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phones only");
  const name = (await page.locator("tr[data-player] th[scope=row]").first().boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(width - (name.x + name.width)).toBeGreaterThan(width / 3);
  // Long names, too: every pinned cell is the same width, and nothing makes the page itself scroll sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});
