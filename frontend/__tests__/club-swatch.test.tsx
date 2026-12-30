import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { ClubSwatch } from "@/components/club-swatch";
import { GUERNSEY_CSS, guernseySvg, hasGuernsey } from "@/lib/guernsey";
import { team, TEAMS } from "@/lib/teams";

describe("guernsey tags", () => {
  test("every club has its own drawing, well formed and in its own colours", () => {
    const drawings = Object.values(TEAMS).map((t) => {
      expect(hasGuernsey(t), t.code).toBe(true);
      const svg = guernseySvg(t);
      expect(svg).not.toMatch(/undefined|NaN/);
      expect(new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror")).toBeNull();
      const own = [t.colour, t.clash, t.third];
      for (const [fill] of svg.matchAll(/#\w{6}/g)) expect(own, t.code).toContain(fill);
      return svg;
    });
    expect(new Set(drawings).size).toBe(18);
  });

  test("the page's styles carry one rule per club, and one for the tip bars' wider cap where there is an emblem", () => {
    const emblems = ["BRI", "CAR", "GCS", "GWS", "WCE"];
    for (const { code } of Object.values(TEAMS)) {
      expect(GUERNSEY_CSS.split(`[data-guernsey="${code}"]{`)).toHaveLength(2);
      expect(GUERNSEY_CSS.split(`[data-guernsey="${code}"][data-cap]{`)).toHaveLength(emblems.includes(code) ? 2 : 1);
    }
    expect(GUERNSEY_CSS).not.toContain("<");
  });
});

describe("ClubSwatch", () => {
  test("wears the club's tag beside its code", () => {
    render(<ClubSwatch club={team("Footscray")} small />);
    expect(screen.getByText("WBD")).toHaveAttribute("data-guernsey", "WBD");
    expect(screen.getByText("WBD")).toHaveClass("pl-[11px]");
  });

  test("a club without a drawing is a plain field with its code centred", () => {
    render(<ClubSwatch club={team("Tasmania")} />);
    expect(screen.getByText("TAS")).not.toHaveAttribute("data-guernsey");
    expect(screen.getByText("TAS").className).not.toContain("pl-");
  });
});
