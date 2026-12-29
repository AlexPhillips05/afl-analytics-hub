import { expect, type Page } from "@playwright/test";

/** The Fantasy sub-navigation with every page in view: on phones it folds into one line, opened here. */
export async function openFantasyNav(page: Page) {
  const nav = page.getByRole("navigation", { name: "Fantasy" });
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
