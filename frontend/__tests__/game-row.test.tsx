import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { GameRow } from "@/components/game-row";
import { tipColumnWidth } from "@/components/tip-marker";
import { CORRECT, DRAW, LOCKED, PROVISIONAL, UPCOMING, WRONG } from "@/lib/samples";

describe("GameRow", () => {
  test("upcoming: when, where, the seam, the tip and margin; no result", () => {
    render(<GameRow game={UPCOMING} />);

    const row = screen.getByRole("article", { name: "Sydney Swans v Geelong Cats" });
    expect(row).toHaveTextContent("Wed 17 Mar · 4:30pm AWST"); // tests run as a Perth viewer
    expect(row).toHaveTextContent("SCG");
    expect(row).toHaveTextContent("Tip: Sydney Swans, 62% chance.");
    expect(row).toHaveTextContent("SYD 62%");
    expect(row).toHaveTextContent("By 9 pts");
    expect(screen.getByRole("img", { name: "Sydney Swans 62%, Geelong Cats 38%" })).toBeInTheDocument();
    expect(row).not.toHaveTextContent(/ won |Drawn|Locked/);
  });

  test("away tip: chance and margin from the away side; provisional date", () => {
    render(<GameRow game={PROVISIONAL} />);

    const row = screen.getByRole("article");
    expect(row).toHaveTextContent("BRI 57%");
    expect(row).toHaveTextContent("By 7 pts");
    expect(row).toHaveTextContent("Date and time TBC");
  });

  test("locked before the result is in", () => {
    render(<GameRow game={LOCKED} />);

    expect(screen.getByRole("article")).toHaveTextContent("Locked at first bounce · By 9 pts");
  });

  test("correct tip: winner's score first, margin error and bits", () => {
    render(<GameRow game={CORRECT} />);

    const row = screen.getByRole("article");
    expect(row).toHaveTextContent("Correct tip: Brisbane Lions, 56% chance.");
    expect(row).toHaveTextContent("BRI won 96–89");
    expect(row).toHaveTextContent("Off by 2 pts · +0.17 bits");
  });

  test("wrong tip", () => {
    render(<GameRow game={WRONG} />);

    const row = screen.getByRole("article");
    expect(row).toHaveTextContent("Wrong tip: Sydney Swans, 69% chance.");
    expect(row).toHaveTextContent("FRE won 83–71");
    expect(row).toHaveTextContent("Off by 29 pts · −0.70 bits");
  });

  test("draw", () => {
    render(<GameRow game={DRAW} />);

    const row = screen.getByRole("article", { name: "Western Bulldogs v Carlton" });
    expect(row).toHaveTextContent("Draw, counted as correct. Tip: Carlton, 55% chance.");
    expect(row).toHaveTextContent("Drawn 82–82");
    expect(row).toHaveTextContent("Marvel Stadium");
  });

  test("the working opens on demand and reproduces the win chance", async () => {
    const user = userEvent.setup();
    render(<GameRow game={UPCOMING} />);

    const button = screen.getByRole("button", { name: "Working" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");

    const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(panel).not.toHaveAttribute("inert");
    // As printed: Sydney 1639 + 74 = 1713, Geelong 1624 + 7 = 1631, gap 82 -> 61.6%
    expect(within(panel).getAllByText("Strength")).toHaveLength(2);
    expect(panel).toHaveTextContent("1713");
    expect(panel).toHaveTextContent("1631");
    expect(panel).toHaveTextContent("Gap 82 Elo points to Sydney");
    expect(panel).toHaveTextContent("61.6% Sydney");
    expect(panel).not.toHaveTextContent("unrounded"); // rounds to the marker's 62%
  });
});

describe("tipColumnWidth", () => {
  test("a round with no results yet fits markers without an icon", () => {
    expect(tipColumnWidth([UPCOMING, LOCKED])).toBe("6.75rem");
  });

  test("once any game has a result, markers make room for the tick, cross or equals", () => {
    expect(tipColumnWidth([UPCOMING, CORRECT])).toBe("8.125rem");
    expect(tipColumnWidth([WRONG, DRAW])).toBe("8.125rem");
  });
});
