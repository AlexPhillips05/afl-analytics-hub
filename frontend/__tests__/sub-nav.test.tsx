import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

let path = "/fantasy";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

import { ABOUT_PAGES, AboutNav } from "@/components/about-nav";
import { FantasyNav } from "@/components/fantasy-nav";
import { SubNav } from "@/components/sub-nav";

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

  test("the Fantasy pages run Rankings, Fantasy data, Player trends, DPP watch, With / without, Pre-draft list, Mock draft, Bye planner", () => {
    path = "/fantasy/list";
    render(<FantasyNav />);
    expect(screen.getAllByRole("link").map((a) => a.textContent))
      .toEqual(["Rankings", "Fantasy data", "Player trends", "DPP watch", "With / without", "Pre-draft list", "Mock draft", "Bye planner"]);
    expect(screen.getByRole("link", { name: "Pre-draft list" })).toHaveAttribute("aria-current", "page");
  });

  test("phones: the eight Fantasy pages fold under the current one, which opens them; four pages stay one row", async () => {
    path = "/fantasy/dpp-watch";
    const { unmount } = render(<FantasyNav />);
    const button = screen.getByRole("button", { name: "DPP watch Fantasy pages" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    const pages = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(pages.className).toContain("max-lg:hidden");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(pages.className).not.toContain("max-lg:hidden");
    await waitFor(() => expect(pages.className).toContain("max-lg:grid-rows-[1fr]"));
    fireEvent.keyDown(screen.getByRole("link", { name: "Rankings" }), { key: "Escape" });
    await waitFor(() => expect(pages.className).toContain("max-lg:hidden"));   // once the closing has run
    expect(button).toHaveFocus();
    unmount();
    path = "/about";
    render(<SubNav label="About" pages={ABOUT_PAGES.slice(0, 4)} root="/about" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("list").className).not.toContain("hidden");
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
    expect(screen.getByRole("link", { name: "Tip model" })).not.toHaveAttribute("aria-current");
  });
});
