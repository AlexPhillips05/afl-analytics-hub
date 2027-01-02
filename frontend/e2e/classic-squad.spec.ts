import { expect, type Page, test } from "@playwright/test";

// Needs the API running with the real database (Classic prices and the season projection). The squads are solved in the
// browser, which takes a few seconds each.
const SOLVED = { timeout: 30_000 };
const sideways = () => document.documentElement.scrollWidth - window.innerWidth;
const squad = (page: Page) => page.getByRole("group", { name: "The squad", exact: true });
const boxes = (page: Page) => squad(page).locator("[data-box]");
const box = (page: Page, id: string) => squad(page).locator(`[data-box="${id}"]`);
const ids = (page: Page) => boxes(page).evaluateAll((all) => all.map((b) => b.getAttribute("data-box")!).sort());
const improve = (page: Page) => page.getByRole("region", { name: "Improve this squad" });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });

/** Our squad is on show, solved and checked. One found after we pressed something waits to be asked for. */
async function checked(page: Page) {
  await expect(squad(page)).toHaveAttribute("aria-busy", "false", SOLVED);
  const better = improve(page).getByRole("button", { name: "Show it" });
  await expect(better.or(improve(page).getByText(/Nothing worth changing/))).toBeVisible(SOLVED);
  if (await better.isVisible()) await better.click();
  await expect(improve(page)).toContainText(/Nothing worth changing\. \d+ of the 30 are toss-ups/, SOLVED);
}

async function open(page: Page) {
  await page.goto("/fantasy/classic");
  await expect(boxes(page)).toHaveCount(30, SOLVED);
  await checked(page);                                           // worked out in the browser, so the page is live too
}

/** Opens a player beside the squad, or in a sheet on a phone; gives what is open, and his name. */
async function openPlayer(page: Page, id: string, phone: boolean) {
  const name = (await box(page, id).getAttribute("aria-label"))!.split(",")[0];
  await box(page, id).click();
  const panel = page.getByRole(phone ? "dialog" : "region", { name, exact: true });
  await expect(panel).toBeVisible();
  return { panel, name };
}

test.beforeEach(() => test.slow());   // the dev server compiles the page first

test("opens on our 30; Field or List, kept after a reload; Prices and back; no sideways scroll", async ({ page }) => {
  await open(page);
  const views = page.getByRole("group", { name: "View", exact: true });
  await views.getByRole("button", { name: "List" }).click();
  await expect(boxes(page)).toHaveCount(0);
  await expect(squad(page).locator("[data-box-row]")).toHaveCount(30);
  await page.reload();
  await expect(views.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true", SOLVED);
  await expect(squad(page).locator("[data-box-row]")).toHaveCount(30);
  for (const view of ["List", "Field"]) {
    await views.getByRole("button", { name: view }).click();
    await expect(views.getByRole("button", { name: view })).toHaveAttribute("aria-pressed", "true");
    for (const width of [320, 390, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(sideways), `${view}, ${width}px`).toBeLessThanOrEqual(0);
    }
  }
  const pages = page.getByRole("navigation", { name: "Classic views" });
  await pages.getByRole("link", { name: "Prices" }).click();
  await expect(page).toHaveURL(/\/fantasy\/classic\/prices$/, SOLVED);
  await pages.getByRole("link", { name: "Squad" }).click();
  await expect(page).toHaveURL(/\/fantasy\/classic$/, SOLVED);
  await expect(boxes(page)).toHaveCount(30, SOLVED);
});

test("the ground never moves once it is there", async ({ page }) => {
  await page.addInitScript(() => {
    const tops = new Set<number>();
    Object.assign(window, { tops });
    const look = () => {
      const ground = document.querySelector('[data-focus-area][aria-label="The squad"]');
      // Not while it is hidden: the page is streamed, and arrives out of sight.
      if (ground?.querySelector("[data-box]")?.getClientRects().length) {
        tops.add(Math.round(ground.getBoundingClientRect().top + window.scrollY));
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await open(page);
  const tops = () => page.evaluate(() => [...(window as unknown as { tops: Set<number> }).tops]);
  expect(await tops()).toHaveLength(1);
  await button(page, "Fast start").click();
  await checked(page);
  expect(await tops(), "after another squad").toHaveLength(1);
});

test("lock a player and rule another out: ours is solved again around them", async ({ page }, info) => {
  const phone = info.project.name === "phone";
  await open(page);
  const [kept, gone] = await ids(page);
  const lock = await openPlayer(page, kept, phone);
  await lock.panel.getByRole("button", { name: "Lock", exact: true }).click();
  await expect(lock.panel.getByRole("button", { name: "Unlock" })).toBeVisible(SOLVED);
  await lock.panel.getByRole("button", { name: "Close" }).click();
  await checked(page);
  await expect(box(page, kept)).toHaveAccessibleName(/, locked/);

  const out = await openPlayer(page, gone, phone);
  await out.panel.getByRole("button", { name: "Rule out" }).click();
  await expect(out.panel).toBeHidden(SOLVED);                    // he is no longer in the squad
  await checked(page);
  await expect(boxes(page)).toHaveCount(30);
  await expect(box(page, gone)).toHaveCount(0);
  await expect(box(page, kept)).toHaveCount(1);
  await button(page, `Allow ${out.name}`).click();
  await expect(box(page, gone)).toHaveCount(1, SOLVED);
});

test("your own average for a player counts, and ours comes back", async ({ page }, info) => {
  await open(page);
  const [id] = await ids(page);
  const { panel, name } = await openPlayer(page, id, info.project.name === "phone");
  const field = panel.getByRole("textbox", { name: `${name}'s average` });
  const ours = await field.inputValue();
  await field.fill("250");
  await field.press("Enter");
  await expect(panel.getByRole("alert").filter({ hasText: "up to 200" })).toBeVisible();
  await field.fill("150");
  await field.press("Enter");
  await expect(panel).toContainText(`Ours: ${ours}`);
  await panel.getByRole("button", { name: "Close" }).click();
  await checked(page);
  await expect(box(page, id)).toHaveAccessibleName(/\d{3} points projected in Round \d+, .*your numbers/);
  await button(page, `Use our numbers for ${name}`).click();
  await checked(page);
  await expect(box(page, id)).not.toHaveAccessibleName(/your numbers/);
});

test("a swap makes the squad yours, and Undo gives ours back", async ({ page }, info) => {
  await open(page);
  const before = await ids(page);
  const { panel } = await openPlayer(page, before[0], info.project.name === "phone");
  const swap = panel.getByRole("button", { name: /^Swap in / }).first();
  await expect(swap).toBeVisible(SOLVED);
  await swap.click();
  await expect(page.getByText("Your own squad.")).toBeVisible();
  await expect(panel).toBeHidden();
  await expect(box(page, before[0])).toHaveCount(0);
  await expect(boxes(page)).toHaveCount(30);
  await button(page, "Undo").click();
  await expect(page.getByText("Your own squad.")).toBeHidden();
  expect(await ids(page)).toEqual(before);
  await expect(button(page, "Undo")).toBeDisabled();
});

test("start empty, add a player, fill the rest; a reload keeps the squad", async ({ page }, info) => {
  const phone = info.project.name === "phone";
  await open(page);
  await button(page, "Start empty").click();
  await expect(boxes(page)).toHaveCount(0);
  await expect(squad(page).locator("[data-empty]")).toHaveCount(30);
  await squad(page).locator('[data-empty="RUC"]').first().click();
  const list = page.getByRole(phone ? "dialog" : "region", { name: "Add a ruck", exact: true });
  await list.getByRole("button", { name: /^Add / }).first().click();
  await expect(list).toContainText("Rucks: 1 of 3 picked.");
  await list.getByRole("button", { name: "Close" }).click();
  const [mine] = await ids(page);
  await button(page, "Fill the rest").first().click();           // on a phone it is in the status line too
  await expect(boxes(page)).toHaveCount(30, SOLVED);
  await expect(box(page, mine)).toHaveCount(1);
  const full = await ids(page);
  await page.reload();
  await expect(page.getByText("Your own squad.")).toBeVisible(SOLVED);
  await expect(boxes(page)).toHaveCount(30);
  expect(await ids(page)).toEqual(full);
});

test("build our squad around a player we left out", async ({ page }, info) => {
  const phone = info.project.name === "phone";
  await open(page);
  if (phone) await button(page, "Build around a player").click();
  const list = page.getByRole(phone ? "dialog" : "region", { name: "Build around a player", exact: true });
  const pick = list.getByRole("button", { name: /^Build around / }).first();
  const name = (await pick.getAttribute("aria-label"))!.split(",")[0].replace("Build around ", "");
  await pick.click();
  await expect(page.getByRole("status").filter({ hasText: /^With .*Out: / })).toBeVisible(SOLVED);
  await expect(squad(page).getByRole("button", { name: new RegExp(`^${name}, .*locked`) })).toBeVisible();
  await expect(boxes(page)).toHaveCount(30);
});

test("the stat on each player can be changed and is kept; each player says his price change", async ({ page }) => {
  await open(page);
  const picker = page.getByRole("combobox", { name: "Stats" });
  const figures = (name: string) => squad(page).locator(`[data-stat="${name}"]`);
  await expect(picker).toHaveValue("owned");
  await expect(figures("owned").first()).toHaveText(/^\d+(\.\d)?%$/);
  await picker.selectOption("Chance of playing");
  await expect(figures("plays")).toHaveCount(30);
  await page.reload();
  await expect(picker).toHaveValue("plays", SOLVED);
  await expect(figures("plays")).toHaveCount(30, SOLVED);
  await expect(page.getByRole("button", { name: /^After R\d+$/ })).toHaveAttribute("aria-pressed", "true");
});

test("the next round has its own opponents and captain; a captain chosen there stays there", async ({ page }, info) => {
  await open(page);
  const round = page.getByRole("group", { name: "Round on show" });
  const captain = () => boxes(page).evaluateAll((all) =>
    all.find((b) => b.getAttribute("aria-label")!.includes(", captain,"))!.getAttribute("data-box")!);
  const ours = await captain();
  const before = await round.locator("p").textContent();
  await round.getByRole("button", { name: /^Next round/ }).click();
  await expect(round.locator("p")).not.toHaveText(before!);
  const second = await captain();
  const other = (await ids(page)).find((id) => id !== second && id !== ours)!;
  const { panel } = await openPlayer(page, other, info.project.name === "phone");
  await panel.getByRole("button", { name: "Captain" }).first().click();
  await expect(panel.getByRole("button", { name: "Use ours" })).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  expect(await captain()).toBe(other);
  await round.getByRole("button", { name: /^Previous round/ }).click();
  expect(await captain()).toBe(ours);
});
