// The Season chances page (/ladder/chances): measures, order, the chart's axis and words. Pure.

import type { ChanceKey, LadderChances } from "@/lib/api";
import { niceStep } from "@/lib/rating-chart";

export type Measure = "finals" | "top4" | "grand_final" | "premier";

/** The chart's switch, with each measure's name in a sentence. */
export const MEASURES: { key: Measure; label: string; phrase: string }[] = [
  { key: "premier", label: "Premiers", phrase: "winning the flag" },
  { key: "grand_final", label: "Grand Final", phrase: "making the Grand Final" },
  { key: "top4", label: "Top 4", phrase: "finishing in the top 4" },
  { key: "finals", label: "Finals", phrase: "playing finals" },
];

/** ?measure=top4 -> "top4"; anything else is the default, the flag. */
export function parseMeasure(v: string | string[] | undefined): Measure {
  const asked = Array.isArray(v) ? v[0] : v;
  return MEASURES.find((m) => m.key === asked)?.key ?? "premier";
}

export type Column = { key: ChanceKey; label: string; title: string };

/** The list's columns, in season order. The last 8 is its own stage only with a Wildcard round (top 10, from 2026). */
export function chanceColumns(finalsSpots: number): Column[] {
  return [
    { key: "finals", label: "Finals", title: `Finishes in the top ${finalsSpots}` },
    { key: "top4", label: "Top 4", title: "Finishes in the top 4" },
    ...(finalsSpots === 10 ? [{ key: "last8", label: "Last 8", title: "Still in after the Wildcard round" } as const] : []),
    { key: "last6", label: "Last 6", title: "Still in after the first week of the final eight" },
    { key: "prelim", label: "Prelim", title: "Plays in a preliminary final" },
    { key: "grand_final", label: "GF", title: "Plays in the Grand Final" },
    { key: "premier", label: "Flag", title: "Wins the premiership" },
  ];
}

type Team = LadderChances["teams"][number];

/** A club's chances at the season's latest point. */
export const latest = (team: Team) => team.points[team.points.length - 1];

/** Clubs by their latest chance at a stage, likeliest first; level clubs by the later stages, then the order sent. */
export function rankBy(teams: Team[], key: ChanceKey): Team[] {
  const tie: ChanceKey[] = [key, "premier", "grand_final", "prelim", "last6", "last8", "top4", "finals"];
  return teams
    .map((t, i) => ({ t, i }))
    .sort((a, b) => {
      for (const k of tie) {
        const d = latest(b.t)[k] - latest(a.t)[k];
        if (d !== 0) return d;
      }
      return a.i - b.i;
    })
    .map(({ t }) => t);
}

/** The clubs drawn when the page opens: the `count` with the highest flag chance at any point of the season. All 18
 *  lines at once would bury the contenders under a dozen lines near zero. */
export function contenders(teams: Team[], count = 8): string[] {
  const peak = (t: Team) => Math.max(...t.points.map((p) => p.premier));
  return [...teams].sort((a, b) => peak(b) - peak(a)).slice(0, count).map((t) => t.team);
}

/** The chart's axis from 0% up to a round number above the highest chance drawn (never past 100%). */
export function chanceAxis(highest: number): { min: number; max: number; ticks: { value: number; label: string }[] } {
  const step = Math.max(niceStep(Math.max(highest, 0.05) * 100, 5), 1);
  const top = Math.min(Math.ceil((highest * 100) / step) * step || step, 100);
  const ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push({ value: v / 100, label: `${v}%` });
  return { min: 0, max: top / 100, ticks };
}

/** The title chip: "Pre-season", "After R12", "After the semi-finals", or "Final" once the flag is won. */
export function chancesStatus(chances: Pick<LadderChances, "slots">): string {
  const slot = chances.slots[chances.slots.length - 1];
  if (slot.label === "GF") return "Final";
  return slot.name.replace(/^After Round /, "After R").replace("the Opening Round", "OR");
}
