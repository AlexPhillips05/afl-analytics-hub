import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test } from "vitest";

import { ScaleSwitch, useRatingScale } from "@/components/scale-switch";

beforeEach(() => localStorage.clear());

test("points by default; choosing Elo is remembered", async () => {
  const user = userEvent.setup();
  render(<ScaleSwitch pointsAvailable />);

  expect(screen.getByRole("group", { name: "Show ratings as" })).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "Points" })).toBeChecked();
  await user.click(screen.getByRole("radio", { name: "Elo" }));
  expect(screen.getByRole("radio", { name: "Elo" })).toBeChecked();
  expect(localStorage.getItem("rating-scale")).toBe("elo");
});

test("a saved choice is used", () => {
  localStorage.setItem("rating-scale", "elo");
  render(<ScaleSwitch pointsAvailable />);

  expect(screen.getByRole("radio", { name: "Elo" })).toBeChecked();
});

function Scale({ available }: { available: boolean }) {
  return <p>{useRatingScale(available)}</p>;
}

test("with no points scale the hook gives Elo, even with points saved", () => {
  localStorage.setItem("rating-scale", "points");
  render(<Scale available={false} />);

  expect(screen.getByText("elo")).toBeInTheDocument();
});

test("hidden when there's no points scale", () => {
  const { container } = render(<ScaleSwitch pointsAvailable={false} />);

  expect(container).toBeEmptyDOMElement();
});
