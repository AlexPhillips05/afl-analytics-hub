import { type BrowserContext, expect, type Page, test } from "@playwright/test";

// Needs the API running with the real database (the latest season's board).

/** Set up a 6-team league with 1 DEF, 1 MID, 1 RUC, 1 FWD and 3 INT (42 picks) and open the room. */
async function start(page: Page, context: BrowserContext, phone: boolean, extra: Record<string, string> = {}): Promise<Page> {
  await page.goto("/fantasy/mock-draft");
  const settings = { Teams: "6", DEF: "1", MID: "1", RUC: "1", FWD: "1", INT: "3", "Your position": "2", ...extra };
  for (const [label, value] of Object.entries(settings)) await page.getByRole("combobox", { name: label, exact: true }).selectOption(value);
  await page.getByRole("button", { name: "Fast" }).click();
  const button = page.getByRole("button", { name: "Start draft" });
  if (phone) {
    await button.click();
    await page.waitForURL("**/draft-room");
    return page;
  }
  const opened = context.waitForEvent("page");
  await button.click();
  return opened;
}
const saved = (page: Page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => /^btp-mock-draft-\d+$/.test(k))!;
  return JSON.parse(localStorage.getItem(key)!) as { picks: string[]; userTeam: number };
});
const draftButton = (room: Page) => room.getByRole("button", { name: /^Draft: / }).first();

test.beforeEach(() => test.slow());   // the dev server compiles both pages

test("a whole draft: refresh, undo, results and another go", async ({ page, context }, info) => {
  const phone = info.project.name === "phone";
  const room = await start(page, context, phone);
  await expect(room.getByRole("contentinfo")).toHaveCount(0);                     // no site footer
  await expect(draftButton(room)).toBeEnabled({ timeout: 15_000 });
  expect((await saved(room)).picks).toHaveLength(1);

  await draftButton(room).click();
  await room.getByRole("button", { name: "Skip to my pick" }).click();
  await expect.poll(async () => (await saved(room)).picks.length).toBe(10);       // seat 2 of 6: picks 2 and 11
  await room.reload();
  await expect(room.getByRole("button", { name: "Resume" })).toBeVisible();        // a saved draft waits
  expect((await saved(room)).picks).toHaveLength(10);
  await room.getByRole("button", { name: "Undo my pick" }).click();
  await expect.poll(async () => (await saved(room)).picks.length).toBe(1);

  const results = room.getByRole("heading", { name: /^You finished \d of 6$/ });
  for (let turn = 0; turn < 7; turn++) {
    await expect(draftButton(room)).toBeEnabled();
    await draftButton(room).click();
    const skip = room.getByRole("button", { name: "Skip to my pick" });
    await expect(skip.or(results)).toBeVisible();
    if (await skip.isVisible() && await skip.isEnabled()) await skip.click();
  }
  await expect(results).toBeVisible();
  const download = room.waitForEvent("download");
  await room.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/^behind-the-posts-mock-draft-\d{4}\.csv$/);
  await room.getByRole("button", { name: "Draft again" }).click();
  await expect.poll(async () => (await saved(room)).picks.length).toBeLessThan(5);
});

test("the clock runs out and picks for you", async ({ page, context }, info) => {
  const room = await start(page, context, info.project.name === "phone", { "Your clock": "30", "Your position": "1" });
  await expect(room.getByRole("timer")).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await saved(room)).picks.length, { timeout: 40_000 }).toBeGreaterThan(0);
});

test("layouts on a computer, one panel at a time on a phone; the page never scrolls sideways", async ({ page, context }, info) => {
  const phone = info.project.name === "phone";
  const room = await start(page, context, phone, { "Your position": "1", Teams: "20" });
  await expect(draftButton(room)).toBeEnabled({ timeout: 15_000 });
  const grid = room.getByRole("region", { name: "Draft board" });
  if (phone) {
    await expect(grid).toHaveCount(0);
    await room.getByRole("button", { name: "Board", exact: true }).click();
    await expect(grid).toBeVisible();
  } else {
    await expect(grid).toBeVisible();
    await expect(room.getByRole("region", { name: "My team" })).toHaveCount(0);
    await room.getByRole("button", { name: "Board on top" }).click();
    await expect(room.getByRole("region", { name: "My team" })).toBeVisible();
    await room.getByRole("button", { name: "Hide players" }).click();
    await expect(room.getByRole("searchbox", { name: "Search players" })).toBeHidden();
    await expect(grid).toBeVisible();
  }
  expect(await room.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  // The panels scroll, not the page, so the band and needs line stay in view.
  expect(await room.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
});

test("a second room takes the draft; the first goes read-only until it takes it back", async ({ page, context }, info) => {
  const first = await start(page, context, info.project.name === "phone", { "Your position": "1" });
  await expect(draftButton(first)).toBeEnabled({ timeout: 15_000 });
  const second = await context.newPage();
  await second.goto("/draft-room");
  await expect(draftButton(second)).toBeEnabled();
  await expect(first.getByRole("button", { name: "Use this tab" })).toBeVisible();
  await expect(draftButton(first)).toBeDisabled();
  await first.getByRole("button", { name: "Use this tab" }).click();
  await expect(draftButton(first)).toBeEnabled();
  await expect(second.getByRole("button", { name: "Use this tab" })).toBeVisible();
});

test("leaving the draft closes its tab, or goes back to setup where there is no other tab", async ({ page, context }, info) => {
  const phone = info.project.name === "phone";
  const room = await start(page, context, phone);
  const leave = room.getByRole("link", { name: "Leave draft" });
  await expect(draftButton(room)).toBeEnabled({ timeout: 15_000 });
  if (phone) {
    await leave.click();
    await page.waitForURL("**/fantasy/mock-draft");
  } else {
    const closed = room.waitForEvent("close");
    await leave.click();
    await closed;
    await page.bringToFront();
  }
  await expect(page.getByRole("button", { name: "Resume draft" })).toBeVisible();
});

test("with setup's tab closed, leaving goes to setup in the draft's tab", async ({ page, context }, info) => {
  test.skip(info.project.name === "phone", "one tab on phones");
  const room = await start(page, context, false);
  await expect(draftButton(room)).toBeEnabled({ timeout: 15_000 });
  await page.close();
  await room.getByRole("link", { name: "Leave draft" }).click();
  await room.waitForURL("**/fantasy/mock-draft");
});

test("a new draft waits for the siren; deleting it from setup lets go of the open room", async ({ page, context }, info) => {
  const phone = info.project.name === "phone";
  const room = await start(page, context, phone, { "Your position": "1" });
  await expect(room.getByText("Starting", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(draftButton(room)).toBeDisabled();
  await expect(room.getByText("Your pick", { exact: true })).toBeVisible();
  await expect(draftButton(room)).toBeEnabled();
  const setup = phone ? await context.newPage() : page;
  if (phone) await setup.goto("/fantasy/mock-draft");
  else await setup.bringToFront();
  await setup.getByRole("button", { name: "Delete draft" }).click();
  await setup.getByRole("button", { name: "Delete it" }).click();
  await expect(setup.getByRole("button", { name: "Resume draft" })).toHaveCount(0);
  await room.getByRole("button", { name: "Use this tab" }).click();
  await expect(room.getByRole("heading", { name: "No draft to show" })).toBeVisible();
});
