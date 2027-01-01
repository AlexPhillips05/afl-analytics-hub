import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RoundTips } from "@/lib/api";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, getTips: vi.fn() };
});

const { ApiError, getTips } = await import("@/lib/api");
const { GET } = await import("@/app/api/squiggle/tips/route");

const ROUND: RoundTips = {
  season: 2027,
  round_number: 1,
  round_name: "Round 1",
  source: "live",
  games: [
    {
      fixture_id: "a",
      start_time: "2027-03-12T08:30:00Z",
      time_confirmed: true,
      venue: "M.C.G.",
      home_team: "Carlton",
      away_team: "Richmond",
      tip: "Carlton",
      home_win_prob: 0.72,
      pred_home_margin: 21.2,
      pred_total: null,
      margin_spread: null,
      rain_points: null,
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
      market: null,
      weather: null,
    },
  ],
};

const call = (query = "") => GET(new Request(`https://www.behindtheposts.au/api/squiggle/tips${query}`));

beforeEach(() => {
  vi.mocked(getTips).mockReset();
});

describe("GET /api/squiggle/tips", () => {
  it("returns the current live round in Squiggle's fields, cached on the CDN", async () => {
    vi.mocked(getTips).mockResolvedValue(ROUND);
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(res.headers.get("Cache-Control")).toBe("public, s-maxage=300, stale-while-revalidate=60");
    const body = await res.json();
    expect(body.year).toBe(2027);
    expect(body.tips[0]).toMatchObject({ hteam: "Carlton", tip: "Carlton", hconfidence: 72, hmargin: 21.2 });
    expect(getTips).toHaveBeenCalledWith({ season: undefined, round: undefined, source: "live" });
  });

  it("passes year and round through, live only", async () => {
    vi.mocked(getTips).mockResolvedValue(ROUND);
    await call("?year=2026&round=3");
    expect(getTips).toHaveBeenCalledWith({ season: 2026, round: 3, source: "live" });
  });

  it("refuses a query that isn't a whole number", async () => {
    const res = await call("?round=abc");
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(getTips).not.toHaveBeenCalled();
  });

  it("answers 404 when there are no live tips for the round", async () => {
    vi.mocked(getTips).mockRejectedValue(new ApiError(404, "/api/tips returned 404"));
    const res = await call("?year=2030&round=1");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No live tips for that round" });
  });

  it("answers 502 without revealing the API address when the API can't be reached", async () => {
    vi.mocked(getTips).mockRejectedValue(new ApiError(0, "Could not reach the API at https://api.example.internal"));
    const res = await call();
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).not.toContain("api.example.internal");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
