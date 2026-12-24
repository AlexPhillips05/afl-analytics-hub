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

  test("the Fantasy pages run Rankings, Player trends, Fantasy data, Pre-draft list, Mock draft", () => {
    path = "/fantasy/list";
    render(<FantasyNav />);
    const full = (a: HTMLElement) => a.querySelector("[data-full]")?.textContent ?? a.textContent;
    expect(screen.getAllByRole("link").map(full))
      .toEqual(["Rankings", "Player trends", "Fantasy data", "Pre-draft list", "Mock draft"]);
    expect(screen.getByRole("link", { name: "Pre-draft list" })).toHaveAttribute("aria-current", "page");
  });

  test("phones get one-word labels so all five fit; the links keep their full names", () => {
    path = "/fantasy";
    render(<FantasyNav />);
    const short = (name: string) => {
      const link = screen.getByRole("link", { name });
      return link.querySelector("[aria-hidden=true]")?.textContent ?? link.textContent;   // no short label: the full one
    };
    expect(["Rankings", "Player trends", "Fantasy data", "Pre-draft list", "Mock draft"].map(short))
      .toEqual(["Rankings", "Trends", "Data", "List", "Mock draft"]);
  });

  test("Mock draft is current on its page", () => {
    path = "/fantasy/mock-draft";
    render(<FantasyNav />);
    expect(screen.getByRole("link", { name: "Mock draft" })).toHaveAttribute("aria-current", "page");
  });

  test("Fantasy data is current on its page", () => {
    path = "/fantasy/data";
    render(<FantasyNav />);
    expect(screen.getByRole("link", { name: "Fantasy data" })).toHaveAttribute("aria-current", "page");
  });

  test("a row wider than its view fades the side with more links past it", () => {
    path = "/fantasy";
    const sw = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(400);
    const cw = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(343);
    try {
      render(<FantasyNav />);
      const mask = screen.getByRole("navigation", { name: "Fantasy" }).style.maskImage;
      // Not scrolled yet: the end fades (more links to the right), the start doesn't.
      expect(mask).toMatch(/calc\(100% - 2rem\), transparent\)$/);
      expect(mask).not.toMatch(/^linear-gradient\(to right, transparent/);
    } finally {
      sw.mockRestore();
      cw.mockRestore();
    }
  });

  test("a row that fits has no fade", () => {
    path = "/fantasy";
    render(<FantasyNav />);
    expect(screen.getByRole("navigation", { name: "Fantasy" }).style.maskImage).toBe("");
  });

  test("About keeps its pages and labels", () => {
    path = "/about/ladder";
    render(<AboutNav />);
    expect(screen.getByRole("navigation", { name: "About" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ladder" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "The model" })).not.toHaveAttribute("aria-current");
  });
});
