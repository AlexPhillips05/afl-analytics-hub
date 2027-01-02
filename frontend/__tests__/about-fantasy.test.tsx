import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import AboutFantasyPage from "@/app/about/fantasy/page";
import { ABOUT_PAGES } from "@/components/about-nav";

vi.mock("next/navigation", () => ({ usePathname: () => "/about/fantasy" }));

test("explains the fantasy model in sections, shows the replay table and links back", () => {
  render(<AboutFantasyPage />);

  expect(screen.getByRole("heading", { level: 1, name: "About the fantasy projections" })).toBeInTheDocument();
  const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  expect(headings).toEqual([
    "How a player's next game is projected",
    "How the rest of the season is projected",
    "The chance of averaging 100",
    "How it was tested",
    "Where it falls short",
    "Tiers, VORP and league settings",
    "Positions",
    "Your pre-draft list",
    "Mock draft",
    "Player trends",
    "DPP watch",
    "With / without",
    "Bye planner",
    "Classic prices",
    "Classic squad",
    "Classic weekly trades",
    "The vice-captain loophole",
    "Fantasy data",
    "Defence vs position",
    "Wet weather"
  ]);
  expect(screen.getByRole("table", { name: /replay by stage of the season/i })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to the fantasy rankings" })).toHaveAttribute("href", "/fantasy");
});

test("the About nav lists Fantasy as a live page", () => {
  expect(ABOUT_PAGES).toContainEqual({ href: "/about/fantasy", label: "Fantasy" });
});
