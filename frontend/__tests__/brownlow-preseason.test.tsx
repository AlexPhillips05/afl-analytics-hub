import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { BrownlowPreseason } from "@/components/brownlow-preseason";

test("the pre-season page names the season, its chips, the wait, and links to the last count", () => {
  render(<BrownlowPreseason season={2027} previous={2026} seasonSelect={<span>select</span>} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Brownlow · 2027");
  expect(screen.getByText("LIVE")).toBeTruthy();
  expect(screen.getByText("Pre-season")).toBeTruthy();
  expect(screen.getByText(/The projection starts once Round 1/)).toBeTruthy();
  const link = screen.getByRole("link", { name: "See how the 2026 count unfolded" });
  expect(link.getAttribute("href")).toBe("/brownlow?season=2026");
});

test("without an earlier count there is no link back", () => {
  render(<BrownlowPreseason season={2027} seasonSelect={null} />);
  expect(screen.queryByRole("link", { name: /count unfolded/ })).toBeNull();
});
