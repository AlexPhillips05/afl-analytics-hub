import { expect, type Page, test } from "@playwright/test";

import { openSubNav } from "./fantasy-nav";

// Needs the API running with the real database (fixtures 2022-2027 and predictions loaded).

/** Colour mode: in the band from 1024px; below that it is inside the Menu, so open it first. */
async function colourMode(page: Page) {
  const menu = page.getByRole("button", { name: "Menu" });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole("group", { name: "Colour mode" });
}

/** The main navigation: inline from 1024px; below that it is inside the Menu, so open it first. */
async function mainNav(page: Page) {
  const menu = page.getByRole("button", { name: "Menu" });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole("navigation", { name: "Main" });
}

test("home shows the current round's tips", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^(Opening Round|Round \d+|.*Finals?) · \d{4}/);
  await expect(page.getByRole("article").first()).toBeVisible();
  await expect(page.getByRole("region", { name: /season · (Backtest|Live tips)/ })).toBeVisible();
});

test("2027 Round 1: nine games, opening with Sydney v Geelong", async ({ page }) => {
  await page.goto("/?season=2027&round=1");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Round 1 · 2027");
  await expect(page.getByRole("article")).toHaveCount(9);
  // Live tips are re-predicted until first bounce, so check the shape, not today's numbers.
  await expect(page.getByRole("article", { name: "Sydney Swans v Geelong Cats" })).toContainText(/(SYD|GEE) \d{1,2}%/);
});

test("a backtest round shows results", async ({ page }) => {
  await page.goto("/?season=2026&round=29");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Grand Final · 2026");
  await expect(page.getByRole("article")).toContainText("BRI won 89–96");
  await expect(page.getByRole("article")).toContainText("Correct tip: Brisbane Lions");
  await expect(page.locator("p", { hasText: "tips correct this round" })).toContainText("1/1"); // the round score
});

test("a game's working opens on demand", async ({ page }) => {
  await page.goto("/?season=2027&round=1");

  const row = page.getByRole("article", { name: "Sydney Swans v Geelong Cats" });
  await row.getByRole("button", { name: "Working" }).click();
  await expect(row.getByText(/^Gap \d+ Elo points to (Sydney|Geelong)$/)).toBeVisible();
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

  await (await colourMode(page)).getByRole("radio", { name: "Dark" }).check();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await expect((await colourMode(page)).getByRole("radio", { name: "Dark" })).toBeChecked();
});

for (const [label, path, title] of [
  ["Fantasy", "/fantasy", /^Fantasy rankings · \d{4}$/],
] as const) {
  test(`${label} is in the menu and opens its page`, async ({ page }) => {
    await page.goto("/about");

    const nav = await mainNav(page);
    // In the narrow-screen menu a section with sub-pages is a button that unfolds them.
    const fold = nav.getByRole("button", { name: label, exact: true });
    const folds = await fold.isVisible();
    if (folds) await fold.click();
    await nav.getByRole("link", { name: folds ? "Rankings" : label, exact: true }).click();

    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect((await mainNav(page)).getByRole("link", { name: folds ? "Rankings" : label, exact: true }))
      .toHaveAttribute("aria-current", "page");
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

  const nav = await mainNav(page);
  // In the narrow-screen menu Ladder unfolds its pages; the first "Ladder" link is then its own (About has one too).
  const fold = nav.getByRole("button", { name: "Ladder", exact: true });
  if (await fold.isVisible()) await fold.click();
  await nav.getByRole("link", { name: "Ladder", exact: true }).first().click();

  await expect(page).toHaveURL("/ladder");
  await expect((await mainNav(page)).getByRole("link", { name: "Ladder", exact: true }).first())
    .toHaveAttribute("aria-current", "page");
});

test("the focus colour is ink in both colour modes, never fluoro", async ({ page }) => {
  await page.goto("/about");
  const focusColour = () =>
    page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.color = "var(--focus)";
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    });

  const mode = await colourMode(page);
  await mode.getByRole("radio", { name: "Light" }).check();
  await expect.poll(focusColour).toBe("rgb(20, 20, 20)");     // ink, #141414
  await mode.getByRole("radio", { name: "Dark" }).check();
  await expect.poll(focusColour).toBe("rgb(236, 236, 230)");  // ink in dark mode, #ecece6
});

test("ladder: the Elo switch changes the Rating column, and Ratings remembers it", async ({ page }) => {
  await page.goto("/ladder");
  const rating = page.locator("tr[data-club]").first().locator("td").nth(5);   // Pts, %, Proj Pts, Proj %, Proj W, Rating
  await expect(rating).toHaveText(/^[+−]\d+\.\d/);

  await page.getByRole("radio", { name: "Elo" }).check();

  await expect(rating).toHaveText(/^1\d{3}(?!\d)/);
  await page.goto("/ratings");
  await expect(page.getByRole("radio", { name: "Elo" })).toBeChecked();
});

test("about: the sub-navigation moves between the About pages", async ({ page }) => {
  await page.goto("/about");
  const about = await openSubNav(page, "About");
  await expect(about.getByRole("link", { name: "Tip model" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "How the ladder is projected" })).toHaveCount(0);

  await about.getByRole("link", { name: "Ladder" }).click();
  await expect(page).toHaveURL("/about/ladder");
  await expect(page.getByRole("heading", { level: 1, name: "About the projected ladder" })).toBeVisible();
  // Desktop marks the About section as the page; the narrow-screen menu marks it "true" (its sub-page is the page).
  const main = await mainNav(page);
  await expect(main.getByRole("link", { name: "About", exact: true })
    .or(main.getByRole("button", { name: "About", exact: true }))).toHaveAttribute("aria-current", /^(page|true)$/);

  await openSubNav(page, "About");
  await about.getByRole("link", { name: "Brownlow" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "About the Brownlow predictor" })).toBeVisible();

  for (const [label, title] of [["Fantasy", "About the fantasy projections"], ["Changelog", "Changelog"],
    ["Support", "Support the site"]]) {
    await openSubNav(page, "About");
    await about.getByRole("link", { name: label }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }
});

test("ladder: 'How the ladder is projected' opens its About page", async ({ page }) => {
  await page.goto("/ladder");

  await page.getByRole("link", { name: "How the ladder is projected" }).click();

  await expect(page).toHaveURL("/about/ladder");
});

test("header: keyboard focus is a chalk ring, drawn inside the link", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard focus is a desktop concern");
  await page.goto("/about");
  const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Fantasy" });
  await link.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");   // focus by keyboard, so :focus-visible applies

  await expect(link).toBeFocused();
  await expect(link).toHaveCSS("outline-color", "rgb(242, 242, 238)");   // band-ink, not fluoro
  await expect(link).toHaveCSS("outline-offset", "-2px");                // inside the nav's scroll box
});

test("about: the sub-navigation doesn't scroll when its links fit", async ({ page }) => {
  await page.goto("/about/ladder");

  const overflow = await page.getByRole("navigation", { name: "About" }).evaluate((nav) => ({
    y: nav.scrollHeight - nav.clientHeight,
    x: nav.scrollWidth - nav.clientWidth,
  }));
  expect(overflow).toEqual({ x: 0, y: 0 });
});

test("the win chance bar keeps a readable width on tablets and small laptops", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "phone", "sets its own widths");
  await page.goto("/");
  const bar = page.locator("main article").first().getByRole("img").first();
  for (const width of [640, 768, 900, 1023, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(async () => (await bar.boundingBox())?.width ?? 0, { message: `bar at ${width}px` }).toBeGreaterThan(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `overflow at ${width}px`).toBeLessThanOrEqual(0);
  }
});
