import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { AboutNav } from "@/components/about-nav";

let pathname = "/about";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

beforeEach(() => {
  pathname = "/about";
});

test("lists the About pages", () => {
  render(<AboutNav />);

  const nav = screen.getByRole("navigation", { name: "About" });
  expect(Array.from(nav.querySelectorAll("a")).map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
    ["Tip model", "/about"],
    ["Ladder", "/about/ladder"],
    ["Brownlow", "/about/brownlow"],
    ["Fantasy", "/about/fantasy"],
    ["Glossary", "/about/glossary"],
    ["Changelog", "/about/changelog"],
    ["Support", "/about/support"],
  ]);
});

test("marks /about as current only on /about itself", () => {
  render(<AboutNav />);

  expect(screen.getByRole("link", { name: "Tip model" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Ladder" })).not.toHaveAttribute("aria-current");
});

test("marks a sub-page as current, not /about", () => {
  pathname = "/about/ladder";
  render(<AboutNav />);

  expect(screen.getByRole("link", { name: "Ladder" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Tip model" })).not.toHaveAttribute("aria-current");
});
