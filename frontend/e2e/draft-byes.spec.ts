import { expect, test } from "@playwright/test";

// Needs the API running with the real database. 2025 is over, so its byes never change; the pre-season board shows them all.
const sideways = () => document.documentElement.scrollWidth - window.innerWidth;
const tags = "table [data-bye]";

test.beforeEach(() => test.slow());   // the dev server compiles the pages

test("season rankings: byes switch on in the URL and never widen the page", async ({ page }) => {
  await page.goto("/fantasy?season=2025&round=-1");
  await expect(page.locator("tr[data-player]").first()).toBeVisible();
  await expect(page.locator(tags)).toHaveCount(0);
  await page.getByRole("group", { name: "Byes" }).getByRole("link", { name: "On" }).click();
  await expect(page).toHaveURL(/byes=1/);
  await expect(page.locator(tags).first()).toHaveText(/^Byes? \d+(, \d+)*$/);
  for (const width of [320, 390, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(sideways), `${width}px`).toBeLessThanOrEqual(0);
  }
});

test("a finished season says there are no byes left", async ({ page }) => {
  await page.goto("/fantasy?season=2025&round=24&byes=1");
  await expect(page.getByText("No byes left this season.")).toBeVisible();
  await expect(page.locator(tags)).toHaveCount(0);
});

test("this round: the players on a bye, one position at a time, and nothing without byes", async ({ page }) => {
  await page.goto("/fantasy/byes?season=2025");
  const round = await page.locator("tr[data-round]").last().getAttribute("data-round");
  await page.goto(`/fantasy?season=2025&view=round&game=${round}&position=DEF`);
  const section = page.locator("details", { hasText: `On a bye in Round ${round}` });
  await expect(section.locator("li").first()).toBeHidden();
  await section.locator("summary").click();
  await expect(section.locator("li").first()).toBeVisible();
  const count = await section.locator("li").count();
  expect(count).toBeLessThanOrEqual(20);
  await expect(section.locator("li", { hasText: "DEF" })).toHaveCount(count);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(sideways)).toBeLessThanOrEqual(0);
  await page.goto("/fantasy?season=2025&view=round&game=24");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/^On a bye in/)).toHaveCount(0);
});

test("pre-draft list: the switch is remembered", async ({ page }, info) => {
  await page.goto("/fantasy/list");
  await expect(page.locator("tr[data-player]").first()).toBeVisible();
  if (info.project.name === "phone") await page.getByRole("button", { name: "List settings" }).click();
  const group = page.getByRole("group", { name: "Byes" });
  test.skip(await group.count() === 0, "no byes left this season");
  await group.getByRole("button", { name: "On" }).click();
  await expect(page.locator(tags).first()).toBeVisible();
  await page.reload();
  await expect(page.locator(tags).first()).toBeVisible();
  expect(await page.evaluate(sideways)).toBeLessThanOrEqual(0);
});

test("mock draft: byes on the rows, the strip over My team, the switch remembered", async ({ page, context }, info) => {
  await page.goto("/fantasy/mock-draft");
  await page.getByRole("combobox", { name: "Your position", exact: true }).selectOption("2");
  const start = page.getByRole("button", { name: "Start draft" });
  let room = page;
  if (info.project.name === "phone") {
    await start.click();
    await page.waitForURL("**/draft-room");
  } else {
    [room] = await Promise.all([context.waitForEvent("page"), start.click()]);
  }
  await room.getByRole("button", { name: "Skip to my pick" }).click();
  const show = room.getByRole("button", { name: "Show byes" });
  await expect(room.getByRole("button", { name: /^Draft: / }).first()).toBeEnabled({ timeout: 15_000 });
  test.skip(await show.count() === 0, "no byes left this season");
  await show.click();
  await expect(room.locator(tags).first()).toHaveText(/^Byes? \d+/);
  await room.getByRole("button", { name: /^Draft: / }).first().click();
  await room.reload();
  await expect(room.getByRole("button", { name: "Hide byes" })).toBeVisible();
  await expect(room.locator(tags, { hasText: "have 1" }).first()).toBeVisible();
  await room.getByRole("button", { name: "My team" }).click();
  const strip = room.getByRole("list", { name: "Your byes" });
  await expect(strip.getByText(/: 1 off$/).first()).toBeAttached();
  // Every cell's text fits its cell.
  expect(await strip.locator("li").evaluateAll((cells) => cells.filter((c) => c.scrollWidth > c.clientWidth).length)).toBe(0);
  expect(await room.evaluate(sideways)).toBeLessThanOrEqual(0);
});
