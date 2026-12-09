import { describe, expect, test } from "vitest";

import { contrastRatio, deltaE, readableTextOn } from "@/lib/color";
import { CLASH_DELTA_E, fieldColours, team, TEAMS, venueName } from "@/lib/teams";

// The AFL Tables names the API returns (data_pipeline/elo/venues.py TEAM_STATE).
const AFL_TABLES_TEAMS = [
  "Adelaide", "Brisbane Lions", "Carlton", "Collingwood", "Essendon", "Footscray", "Fremantle", "GWS", "Geelong",
  "Gold Coast", "Hawthorn", "Melbourne", "North Melbourne", "Port Adelaide", "Richmond", "St Kilda", "Sydney",
  "West Coast",
];

describe("teams", () => {
  test("every club the API can return has display data, with a unique code", () => {
    expect(Object.keys(TEAMS).sort()).toEqual([...AFL_TABLES_TEAMS].sort());
    const codes = Object.values(TEAMS).map((t) => t.code);
    expect(new Set(codes).size).toBe(18);
    expect(codes.every((c) => /^[A-Z]{3}$/.test(c))).toBe(true);
  });

  test("AFL Tables names map to the names fans use", () => {
    expect(team("Footscray")).toMatchObject({ name: "Western Bulldogs", short: "Bulldogs", code: "WBD" });
    expect(team("Sydney").name).toBe("Sydney Swans");
  });

  test.each(Object.entries(TEAMS))("%s badge text meets WCAG AA (4.5:1)", (_, t) => {
    expect(contrastRatio(t.colour, readableTextOn(t.colour))).toBeGreaterThanOrEqual(4.5);
  });

  test.each(Object.entries(TEAMS))("%s clash colour text meets WCAG AA (4.5:1)", (_, t) => {
    expect(contrastRatio(t.clash, readableTextOn(t.clash))).toBeGreaterThanOrEqual(4.5);
  });

  test("an unknown club still renders, with a grey badge", () => {
    expect(team("Tasmania")).toEqual({
      name: "Tasmania", short: "Tasmania", code: "TAS", colour: "#4B5563", clash: "#FFFFFF",
    });
  });

  test("venue names", () => {
    expect(venueName("M.C.G.")).toBe("MCG");
    expect(venueName("Docklands")).toBe("Marvel Stadium");
    expect(venueName("Perth Stadium")).toBe("Optus Stadium");
    expect(venueName("A New Ground")).toBe("A New Ground");
    expect(venueName(null)).toBeNull();
  });
});

describe("colour contrast", () => {
  test("black on white is 21:1", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });

  test("readable text picks dark text on yellow and white on navy", () => {
    expect(readableTextOn("#FFD200")).toBe("#111827");
    expect(readableTextOn("#0f1b33")).toBe("#ffffff");
  });
});

describe("clash colours", () => {
  test("every possible game's two fields read as different colours", () => {
    for (const home of Object.values(TEAMS)) {
      for (const away of Object.values(TEAMS)) {
        if (home === away) continue;
        const f = fieldColours(home, away);
        expect(deltaE(f.home, f.away), `${home.code} v ${away.code}`).toBeGreaterThanOrEqual(CLASH_DELTA_E);
      }
    }
  });

  test("the away club changes only when the primaries clash; home always keeps its primary", () => {
    expect(fieldColours(team("Carlton"), team("Melbourne"))).toEqual({ home: "#0E1E2D", away: "#DA291C" });
    expect(fieldColours(team("Sydney"), team("St Kilda"))).toEqual({ home: "#D3231A", away: "#FFFFFF" });
    expect(fieldColours(team("Sydney"), team("Geelong"))).toEqual({ home: "#D3231A", away: "#1C3C63" });
  });
});
