import { type APIRequestContext, expect, type Page, test as base } from "@playwright/test";

import type { ClassicSquadBoard } from "@/lib/api";
import { money } from "@/lib/classic";

// Weekly trades on the Classic squad page, on a made-up board after Round 5 (classic-board.mjs).
// npm run test:e2e:trades builds the site and starts everything; only the API has to be running.
const test = base.extend<{ board: string }>({ board: ["", { option: true }] });
const SOLVED = { timeout: 45_000 };
const WIDTHS = [320, 390, 768, 1024, 1280, 1440];

const squad = (page: Page) => page.getByRole("group", { name: "The squad", exact: true });
const boxes = (page: Page) => squad(page).locator("[data-box]");
const box = (page: Page, id: string) => squad(page).locator(`[data-box="${id}"]`);
const ids = (page: Page) => boxes(page).evaluateAll((all) => all.map((b) => b.getAttribute("data-box")!).sort());
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const figure = (page: Page, name: string) =>
  page.locator("dl > div").filter({ has: page.locator("dt", { hasText: name }) }).locator("dd");
const trades = (page: Page, round: number) => page.getByRole("region", { name: `Trades for Round ${round}` });
const setup = (page: Page) => page.getByRole("region", { name: "Your team", exact: true });

const boardNow = async (request: APIRequestContext, board: string): Promise<ClassicSquadBoard> =>
  (await request.get(`${board}/api/fantasy/classic/squad`)).json();
/** The round the board starts at; puts it back there. */
async function restart(request: APIRequestContext, board: string): Promise<number> {
  const { first } = await (await request.get(`${board}/round`)).json();
  await moveTo(request, board, first);
  return first;
}
async function moveTo(request: APIRequestContext, board: string, round: number) {
  expect((await request.post(`${board}/round`, { data: String(round) })).ok()).toBe(true);
}

/** Every height the ground has stood at since the page opened. */
async function watchGround(page: Page) {
  await page.addInitScript(() => {
    const tops = new Set<number>();
    Object.assign(window, { tops });
    const look = () => {
      const ground = document.querySelector('[data-focus-area][aria-label="The squad"]');
      if (ground?.querySelector("[data-box]")?.getClientRects().length) {       // the streamed page arrives hidden
        tops.add(Math.round(ground.getBoundingClientRect().top + window.scrollY));
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  return () => page.evaluate(() => [...(window as unknown as { tops: Set<number> }).tops]);
}

/** Our squad, taken as the visitor's to put right. */
async function takeOurs(page: Page) {
  await page.goto("/fantasy/classic");
  await expect(boxes(page)).toHaveCount(30, SOLVED);
  await button(page, "Start from ours").click();
  await expect(setup(page)).toBeVisible();
}
async function setTeam(page: Page, thousands: string) {
  await setup(page).getByLabel(/Money left/).fill(thousands);
  await button(page, "Set as my team").click();
  await expect(setup(page)).toBeHidden();
}
/** What is open for a box or an empty place: beside the squad, or over it on a phone. */
const opened = (page: Page, phone: boolean, name: string) =>
  page.getByRole(phone ? "dialog" : "region", { name, exact: true });
const nameOf = (b: ClassicSquadBoard, id: string) => b.players.find((p) => p.player_id === id)!.name;
const worth = (b: ClassicSquadBoard, who: string[]) =>
  b.players.reduce((t, p) => (who.includes(p.player_id) ? t + p.price : t), 0);

test("set a team, trade one, undo, trade both, and go on to the next round", async ({ page, request, board }, info) => {
  const phone = info.project.name === "phone";
  const round = await restart(request, board);
  const then = await boardNow(request, board);
  const tops = await watchGround(page);
  const panel = trades(page, round);

  await takeOurs(page);
  // Two of ours he rates far lower than we do, so that there is something to trade whatever the projections say.
  const all = await boxes(page).evaluateAll((every) => every.map((b) => b.getAttribute("data-box")!));
  const poor = [all[2], all[7]];
  for (const id of poor) {
    const name = nameOf(then, id);
    await box(page, id).click();
    const open = opened(page, phone, name);
    const field = open.getByRole("textbox", { name: `${name}'s average` });
    await field.fill("30");
    await field.press("Enter");
    await expect(open).toContainText("Ours: ");
    await open.getByRole("button", { name: "Close" }).click();
    await expect(open).toBeHidden();
  }
  await setTeam(page, "85");
  const team = await ids(page);
  await expect(panel).toContainText("2 trades left");
  await expect(panel).toContainText("$85k in the bank");
  await expect(figure(page, "Bank")).toHaveText("$85k");

  // Looked for by themselves beside the squad, when asked on a phone.
  if (phone) await panel.getByRole("button", { name: "Look for trades" }).click();
  await expect(panel.getByRole("heading", { name: "Best trades" })).toBeVisible(SOLVED);
  const pairs = panel.getByRole("group", { name: /^Trade / });
  await expect(pairs).toHaveCount(2);

  // One alone.
  await panel.getByRole("button", { name: /^Make this trade: / }).first().click();
  await expect(panel).toContainText("1 trade left");
  await expect(page.getByRole("status").filter({ hasText: "1 trade made, 1 left." })).toBeVisible();
  const one = await ids(page);
  const [out, came] = [team.filter((id) => !one.includes(id)), one.filter((id) => !team.includes(id))];
  expect([out.length, came.length, one.length]).toEqual([1, 1, 30]);
  expect(poor).toContain(out[0]);
  const left = money(85_000 + worth(then, out) - worth(then, came));
  await expect(figure(page, "Bank")).toHaveText(left);

  await button(page, "Undo").click();
  await expect(panel).toContainText("2 trades left");
  await expect(figure(page, "Bank")).toHaveText("$85k");
  expect(await ids(page)).toEqual(team);

  // Both, kept over a reload. What was found before the trade still holds, so a phone needn't ask again.
  await expect(panel.getByRole("heading", { name: "Best trades" })).toBeVisible(SOLVED);
  await panel.getByRole("button", { name: "Make both trades" }).click();
  await expect(panel).toContainText("0 trades left");
  await expect(panel).toContainText("No trades left this round.");
  const both = await ids(page);
  expect(both.filter((id) => !team.includes(id))).toHaveLength(2);
  const bank = money(85_000 + worth(then, team) - worth(then, both));
  await expect(figure(page, "Bank")).toHaveText(bank);
  expect(await tops(), "heights the ground stood at").toHaveLength(1);
  await page.reload();
  await expect(panel).toContainText("0 trades left", SOLVED);
  await expect(figure(page, "Bank")).toHaveText(bank);
  expect(await ids(page)).toEqual(both);

  // The next round: the same players and bank are the team, at new prices, with two trades again.
  await moveTo(request, board, round + 1);
  const next = await boardNow(request, board);
  expect(worth(next, both)).not.toBe(worth(then, both));
  await page.reload();
  const after = trades(page, round + 1);
  await expect(after).toContainText("2 trades left", SOLVED);
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Round on show" })).toContainText(`Round ${round + 1}`);
  await expect(figure(page, "Bank")).toHaveText(bank);
  await expect(figure(page, "Team value")).toHaveText(money(worth(next, both)));
  expect(await ids(page)).toEqual(both);
  expect(await tops(), "heights the ground stood at, next round").toHaveLength(1);

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await expect(after).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}px`)
      .toBeLessThanOrEqual(0);
  }
});

test("a place left empty isn't money in the bank when the team is edited", async ({ page, request, board }, info) => {
  const phone = info.project.name === "phone";
  const round = await restart(request, board);
  const then = await boardNow(request, board);
  await takeOurs(page);
  await setTeam(page, "85");
  const [id] = await ids(page);
  await box(page, id).click();
  await opened(page, phone, nameOf(then, id)).getByRole("button", { name: "Remove", exact: true }).click();
  await expect(boxes(page)).toHaveCount(29);
  await expect(figure(page, "Bank")).toHaveText(money(85_000 + worth(then, [id])));         // to spend on his place

  page.once("dialog", (d) => d.accept());
  await trades(page, round).getByRole("button", { name: "Edit my team" }).click();
  await expect(setup(page)).toContainText("Fill in your 30 first.");
  await expect(figure(page, "Bank")).toHaveText("–");
  const empty = squad(page).locator("[data-empty]");
  const heading = (await empty.getAttribute("aria-label"))!;
  await empty.click();
  await opened(page, phone, heading).getByRole("button", { name: /^Add / }).first().click();
  await expect(boxes(page)).toHaveCount(30);
  await expect(setup(page).getByLabel(/Money left/)).toHaveValue("85");
});

test("with two left out of a team sheet, the loophole says who to choose", async ({ page, request, board }, info) => {
  const phone = info.project.name === "phone";
  await restart(request, board);
  const then = await boardNow(request, board);
  const [club] = then.sheets;
  const off = then.players.filter((p) => p.team === club && p.games[0]?.[0] === 0)
    .sort((a, b) => b.price - a.price).slice(0, 2);
  await takeOurs(page);
  // Both, as one of them could be the utility, who can't be used for it.
  for (const p of off) {
    if (await box(page, p.player_id).count()) continue;
    const [line] = p.positions;
    const names = then.players.filter((q) => q.positions.length === 1 && q.positions[0] === line && !off.includes(q))
      .map((q) => q.player_id);
    const gone = (await ids(page)).find((id) => names.includes(id))!;
    await box(page, gone).click();
    await opened(page, phone, nameOf(then, gone)).getByRole("button", { name: "Remove", exact: true }).click();
    const empty = squad(page).locator("[data-empty]");
    const heading = (await empty.getAttribute("aria-label"))!;
    await empty.click();
    const list = opened(page, phone, heading);
    await list.getByRole("searchbox").fill(p.name);
    await list.getByRole("button", { name: new RegExp(`^Add ${p.name},`) }).click();
    await expect(box(page, p.player_id)).toBeVisible();
  }
  const advice = page.getByRole("region", { name: "Loophole" });
  await expect(advice).toContainText(/as vice-captain, .* as captain\./, SOLVED);
  await expect(advice).toContainText(/If .* scores \d+ or more, make .* captain before /);
  await advice.getByRole("button", { name: "Use these" }).click();
  await expect(advice).toContainText("In use");
  const [vice, captain] = await advice.locator("p").first().locator("b").allTextContents();
  const last = (name: string) => name.split(/\s/).at(-1)!;
  const holder = (role: string) => squad(page).getByRole("button", { name: new RegExp(`, ${role},`) });
  await expect(holder("captain")).toHaveAccessibleName(new RegExp(last(captain)));
  await expect(holder("vice-captain")).toHaveAccessibleName(new RegExp(last(vice)));
});
