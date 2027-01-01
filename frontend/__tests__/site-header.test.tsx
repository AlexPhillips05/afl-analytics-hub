import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

let path = "/";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

import { SiteHeader } from "@/components/site-header";

beforeEach(() => {
  path = "/";
  window.matchMedia ??= vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

function openMenu() {
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));
  return within(document.getElementById("site-menu")!);
}

test("the menu's Fantasy and About pages stay folded until their row is tapped", () => {
  render(<SiteHeader />);
  const menu = openMenu();
  const fantasy = menu.getByRole("button", { name: "Fantasy" });
  expect(fantasy).toHaveAttribute("aria-expanded", "false");
  expect(menu.queryByRole("link", { name: "Rankings" })).toBeNull();

  fireEvent.click(fantasy);
  expect(fantasy).toHaveAttribute("aria-expanded", "true");
  expect(menu.getByRole("link", { name: "Rankings" })).toHaveAttribute("href", "/fantasy");
  expect(menu.queryByRole("link", { name: "Changelog" })).toBeNull();

  fireEvent.click(fantasy);
  expect(menu.queryByRole("link", { name: "Rankings" })).toBeNull();
});

test("the section you are in starts unfolded, and folds; reopening the menu starts afresh", () => {
  path = "/about/ladder";
  render(<SiteHeader />);
  let menu = openMenu();
  const about = menu.getByRole("button", { name: "About" });
  expect(about).toHaveAttribute("aria-current", "true");
  expect(menu.getByRole("link", { name: "Tip model" })).toBeInTheDocument();
  fireEvent.click(about);
  expect(menu.queryByRole("link", { name: "Tip model" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  menu = openMenu();
  expect(menu.getByRole("link", { name: "Tip model" })).toBeInTheDocument();
});

test("the menu stays in the page while it closes, out of reach, then goes", async () => {
  render(<SiteHeader />);
  const menu = document.getElementById("site-menu")!;
  expect(menu).toHaveAttribute("hidden");
  openMenu();
  expect(menu).not.toHaveAttribute("hidden");
  await waitFor(() => expect(menu.className).toContain("grid-rows-[1fr]"));

  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(menu).not.toHaveAttribute("hidden");
  expect(menu).toHaveAttribute("inert");
  await waitFor(() => expect(menu).toHaveAttribute("hidden"));
});
