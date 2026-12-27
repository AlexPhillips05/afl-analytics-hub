import { describe, expect, it } from "vitest";

import type { Game, RoundTips } from "@/lib/api";
import { squiggleName, toSquiggleTips } from "@/lib/squiggle";

function game(over: Partial<Game>): Game {
  return {
    fixture_id: "CD_M20270140101",
    start_time: "2027-03-12T08:30:00Z",
    time_confirmed: true,
    venue: "M.C.G.",
    home_team: "Carlton",
    away_team: "Richmond",
    tip: "Carlton",
    home_win_prob: 0.719348,
    pred_home_margin: 21.1834,
    locked: false,
    home_elo: 1550,
    away_elo: 1480,
    home_vai: 30,
    away_vai: 0,
    home_lineup: null,
    away_lineup: null,
    lineup_source: null,
    lineup_notes: [],
    result: null,
    ...over,
  } as Game;
}

function round(games: Game[]): RoundTips {
  return { season: 2027, round_number: 1, round_name: "Round 1", source: "live", games };
}

describe("squiggleName", () => {
  it("maps the two names that differ from AFL Tables", () => {
    expect(squiggleName("GWS")).toBe("Greater Western Sydney");
    expect(squiggleName("Footscray")).toBe("Western Bulldogs");
  });

  it("keeps identical and unknown names", () => {
    expect(squiggleName("Brisbane Lions")).toBe("Brisbane Lions");
    expect(squiggleName("Tasmania")).toBe("Tasmania");
  });
});

describe("toSquiggleTips", () => {
  it("returns the round header and a home-tipped game in Squiggle's fields", () => {
    const body = toSquiggleTips(round([game({ locked: true })]));
    expect(body).toEqual({
      source: "Behind the Posts",
      year: 2027,
      round: 1,
      round_name: "Round 1",
      tips: [
        {
          date: "2027-03-12T08:30:00Z",
          venue: "M.C.G.",
          hteam: "Carlton",
          ateam: "Richmond",
          tip: "Carlton",
          hconfidence: 71.93,
          hmargin: 21.18,
          confidence: 71.93,
          margin: 21.18,
          locked: true,
        },
      ],
    });
  });

  it("gives the tipped team's view when the away side is tipped, with Squiggle names", () => {
    const [tip] = toSquiggleTips(
      round([
        game({
          home_team: "GWS",
          away_team: "Footscray",
          tip: "Footscray",
          home_win_prob: 0.3204,
          pred_home_margin: -9.876,
        }),
      ]),
    ).tips;
    expect(tip.hteam).toBe("Greater Western Sydney");
    expect(tip.ateam).toBe("Western Bulldogs");
    expect(tip.tip).toBe("Western Bulldogs");
    expect(tip.hconfidence).toBe(32.04);
    expect(tip.hmargin).toBe(-9.88);
    expect(tip.confidence).toBe(67.96);
    expect(tip.margin).toBe(9.88);
    expect(tip.locked).toBe(false);
  });

  it("writes the start time in UTC without milliseconds, from any offset", () => {
    const [tip] = toSquiggleTips(round([game({ start_time: "2027-03-12T19:30:00+11:00" })])).tips;
    expect(tip.date).toBe("2027-03-12T08:30:00Z");
  });

  it("keeps a venue still to be confirmed as null, and the API's game order", () => {
    const body = toSquiggleTips(
      round([game({ venue: null }), game({ fixture_id: "b", home_team: "Sydney", away_team: "Geelong", tip: "Sydney" })]),
    );
    expect(body.tips[0].venue).toBeNull();
    expect(body.tips.map((t) => t.hteam)).toEqual(["Carlton", "Sydney"]);
  });
});
