import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { RangeBar } from "@/components/range-bar";

const player = { low: 10, high: 30, expected_total: 20, actual_votes: 25 as number | null };

describe("RangeBar", () => {
  test("labels the range, expected and actual", () => {
    render(<RangeBar player={player} max={40} />);
    expect(screen.getByRole("img")).toHaveAccessibleName("Expected 20.0 votes, 10–90% outcome range 10 to 30, actual 25");
  });

  test("the marks slide in from zero to their place on the scale, and the band wipes in", () => {
    const { container } = render(<RangeBar player={player} max={40} row={3} />);
    const bar = container.querySelector<HTMLElement>("[role=img]")!;
    expect(bar.style.getPropertyValue("--row")).toBe("3");
    const slides = container.querySelectorAll<HTMLElement>(".range-slide");
    expect([...slides].map((s) => s.style.transform)).toEqual(["translateX(50%)", "translateX(62.5%)"]);
    expect(slides[1].dataset.mark).toBe("actual");
    expect(container.querySelector(".range-wipe")).toHaveStyle({ left: "25%", width: "max(50%, 3px)" });
  });

  test("no actual tick before the count", () => {
    const { container } = render(<RangeBar player={{ ...player, actual_votes: null }} max={40} />);
    expect(container.querySelectorAll(".range-slide")).toHaveLength(1);
  });
});
