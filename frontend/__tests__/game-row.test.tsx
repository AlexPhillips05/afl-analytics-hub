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
    expect(row).toHaveTextContent("predicted score 81–88");   // home (left) first
    expect(row).toHaveTextContent("Date and time TBC");
  });

  test("locked before the result is in", () => {
    render(<GameRow game={LOCKED} />);

    expect(screen.getByRole("article")).toHaveTextContent("Locked at first bounce · By 9 pts");
  });

  test("the predicted score follows the margin, and is absent without one or once played", () => {
    const { unmount } = render(<GameRow game={UPCOMING} />);
    expect(screen.getByRole("article")).toHaveTextContent("predicted score 101–92");
    unmount();
    const none = render(<GameRow game={{ ...UPCOMING, pred_total: null, margin_spread: null }} />);
    expect(screen.getByRole("article")).not.toHaveTextContent(/predicted score|8 times in 10/i);
    none.unmount();
    render(<GameRow game={CORRECT} />);
    expect(screen.getByRole("article")).not.toHaveTextContent("predicted score ");
    expect(screen.getByRole("article")).toHaveTextContent("Predicted score: ");   // in Working, to compare
  });

  test("correct tip: home score first, as on the bar, margin error and bits", () => {
    render(<GameRow game={CORRECT} />);

    const row = screen.getByRole("article");
    expect(row).toHaveTextContent("Correct tip: Brisbane Lions, 56% chance.");
    expect(row).toHaveTextContent("BRI won 89–96");
    expect(row).toHaveTextContent("Off by 2 pts · +0.17 bits");
  });

  test("wrong tip", () => {
    render(<GameRow game={WRONG} />);

    const row = screen.getByRole("article");
    expect(row).toHaveTextContent("Wrong tip: Sydney Swans, 69% chance.");
    expect(row).toHaveTextContent("FRE won 71–83");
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

describe("GameRow market flag", () => {
  test("the market tips the other club: flagged under the tip, before the game", () => {
    const market = { tip: "Geelong", home_win_prob: 0.45, pred_home_margin: -3, tip_correct: null, margin_error: null, bits: null };
    render(<GameRow game={{ ...UPCOMING, market }} />);

    expect(screen.getByRole("article")).toHaveTextContent("Bookmakers: GEE 55%");
  });

  test("the market tips the other club: its outcome once played", () => {
    const market = { tip: "Fremantle", home_win_prob: 0.48, pred_home_margin: -1, tip_correct: true, margin_error: 11, bits: 0.06 };
    render(<GameRow game={{ ...WRONG, market }} />);

    const row = screen.getByRole("article");
    expect(row).toHaveTextContent("Bookmakers: FRE");
    expect(row).not.toHaveTextContent("FRE 52%");
    expect(row).toHaveTextContent("Bookmakers' tip correct");
  });

  test("no flag when the market agrees or has no tip", () => {
    const market = { tip: "Sydney", home_win_prob: 0.66, pred_home_margin: 12, tip_correct: null, margin_error: null, bits: null };
    const { unmount } = render(<GameRow game={{ ...UPCOMING, market }} />);
    expect(screen.getByRole("article")).not.toHaveTextContent("Bookmakers:");
    unmount();
    render(<GameRow game={UPCOMING} />);
    expect(screen.getByRole("article")).not.toHaveTextContent("Bookmakers");
  });
});

describe("GameRow wet tag", () => {
  test("a wet game carries the rain cloud beside its venue (the amount in its title only); a dry one none", () => {
    const { unmount } = render(<GameRow game={{ ...UPCOMING, weather: { kind: "forecast", rain_mm: 16.2, wind_kmh: 35 } }} />);
    const mark = screen.getByTitle("Very wet: 16mm of rain forecast at the ground on the day");
    expect(mark.parentElement).toHaveTextContent(/^SCG/);
    expect(screen.getByRole("article")).not.toHaveTextContent("Very wet · 16mm");
    unmount();
    render(<GameRow game={{ ...UPCOMING, weather: { kind: "forecast", rain_mm: 2, wind_kmh: 10 } }} />);
    expect(screen.getByRole("article")).not.toHaveTextContent(/wet/i);
  });
});
