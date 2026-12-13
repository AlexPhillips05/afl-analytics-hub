import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import AboutBrownlowPage from "@/app/about/brownlow/page";

test("explains the Brownlow model in three sections and links back", () => {
  render(<AboutBrownlowPage />);

  expect(screen.getByRole("heading", { level: 1, name: "About the Brownlow predictor" })).toBeInTheDocument();
  const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  expect(headings).toEqual([
    "How each game's votes are estimated",
    "How the rest of the season is projected",
    "How it was tested",
  ]);
  expect(screen.getByRole("link", { name: "Back to the Brownlow count" })).toHaveAttribute("href", "/brownlow");
});
