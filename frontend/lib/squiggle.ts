// The public tips feed for Squiggle (squiggle.com.au): one round of live tips in Squiggle's own field names, served
// by app/api/squiggle/tips/route.ts. Pure, so it's tested without the API.
import type { RoundTips } from "@/lib/api";

/** AFL Tables names -> Squiggle's, where they differ (the reverse of data_pipeline/market/names.py). */
export const SQUIGGLE_NAMES: Record<string, string> = {
  GWS: "Greater Western Sydney",
  Footscray: "Western Bulldogs",
};

export const squiggleName = (team: string): string => SQUIGGLE_NAMES[team] ?? team;

export type SquiggleTip = {
  date: string; // first bounce, UTC, ISO 8601 without milliseconds
  venue: string | null; // AFL Tables name (Squiggle uses the same style); null while to be confirmed
  hteam: string;
  ateam: string;
  tip: string;
  hconfidence: number; // home win chance, %
  hmargin: number; // predicted home margin (negative: away favoured)
  confidence: number; // the tipped team's win chance, %
  margin: number; // the tipped team's predicted margin
  locked: boolean; // frozen at first bounce; never changes after
};

export type SquiggleTipsBody = {
  source: "Behind the Posts";
  year: number;
  round: number;
  round_name: string;
  tips: SquiggleTip[];
};

const round2 = (x: number): number => Math.round(x * 100) / 100;

export function toSquiggleTips(roundTips: RoundTips): SquiggleTipsBody {
  return {
    source: "Behind the Posts",
    year: roundTips.season,
    round: roundTips.round_number,
    round_name: roundTips.round_name,
    tips: roundTips.games.map((g) => {
      const homeTipped = g.tip === g.home_team;
      const hconfidence = g.home_win_prob * 100;
      return {
        date: new Date(g.start_time).toISOString().replace(/\.\d{3}Z$/, "Z"),
        venue: g.venue,
        hteam: squiggleName(g.home_team),
        ateam: squiggleName(g.away_team),
        tip: squiggleName(g.tip),
        hconfidence: round2(hconfidence),
        hmargin: round2(g.pred_home_margin),
        confidence: round2(homeTipped ? hconfidence : 100 - hconfidence),
        margin: round2(Math.abs(g.pred_home_margin)),
        locked: g.locked,
      };
    }),
  };
}
