import { expect, type Page } from "@playwright/test";

/** A section's sub-navigation with every page in view: on phones a long one folds into one line, opened here. */
export async function openSubNav(page: Page, name: "Fantasy" | "About") {
  const nav = page.getByRole("navigation", { name });
  const button = nav.getByRole("button");
  await expect(nav).toBeVisible();
  if (await button.isVisible()) {
    // A tap before the dev server's page has hydrated is lost, so retry until it opens.
    await expect(async () => {
      if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
    }).toPass();
  }
  return nav;
}

export const openFantasyNav = (page: Page) => openSubNav(page, "Fantasy");
