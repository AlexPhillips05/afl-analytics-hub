import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

let path = "/fantasy";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

import { AboutNav } from "@/components/about-nav";
import { FantasyNav } from "@/components/fantasy-nav";

describe("sub-navs", () => {
  test("Rankings is current on /fantasy only; Player trends on its page", () => {
    path = "/fantasy";
    const { unmount } = render(<FantasyNav />);
    expect(screen.getByRole("navigation", { name: "Fantasy" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Rankings" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Player trends" })).not.toHaveAttribute("aria-current");
    unmount();
    path = "/fantasy/trends";
    render(<FantasyNav />);
    expect(screen.getByRole("link", { name: "Player trends" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Rankings" })).not.toHaveAttribute("aria-current");
  });

  test("Pre-draft list sits between Rankings and Player trends", () => {
    path = "/fantasy/list";
    render(<FantasyNav />);
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual(["Rankings", "Pre-draft list", "Player trends"]);
    expect(screen.getByRole("link", { name: "Pre-draft list" })).toHaveAttribute("aria-current", "page");
  });

  test("About keeps its pages and labels", () => {
    path = "/about/ladder";
    render(<AboutNav />);
    expect(screen.getByRole("navigation", { name: "About" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ladder" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "The model" })).not.toHaveAttribute("aria-current");
  });
});
