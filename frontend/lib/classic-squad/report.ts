// The four figures over a squad, and what changed between our last squad and this one, in words. Pure.
import type { Evaluation } from "@/lib/classic-squad/evaluate";
import type { Impossible } from "@/lib/classic-squad/solve";
import { AHEAD, type Line, type Squad } from "@/lib/classic-squad/types";
import { money } from "@/lib/classic";

export type Figures = {
  points: number;                    // a round, the mean of the next AHEAD
  cost: number;
  worth: number;                     // expected squad value after them
};

export function figures(e: Evaluation): Figures {
  const ahead = e.rounds.slice(0, AHEAD);
  const points = ahead.length === 0 ? 0 : ahead.reduce((t, r) => t + r.points, 0) / ahead.length;
  return { points, cost: e.cost, worth: e.cost + e.gain };
}

export type Report = { cost: string; cameIn: string[]; wentOut: string[] };

/** `priced`: price figures are on, so squad value means something. The words agree with the rounded figures shown. */
export function compare(before: { squad: Squad; figures: Figures }, after: { squad: Squad; figures: Figures },
                        priced: boolean): Report {
  const points = Math.round(after.figures.points) - Math.round(before.figures.points);
  const thousands = (n: number) => Math.round(n / 1000);
  const worth = priced ? thousands(after.figures.worth) - thousands(before.figures.worth) : 0;
  const parts = [
    points === 0 ? null
      : `${Math.abs(points)} ${points > 0 ? "more" : "fewer"} ${Math.abs(points) === 1 ? "point" : "points"} a round`,
    worth === 0 ? null : `${money(Math.abs(worth) * 1000)} ${worth > 0 ? "more" : "less"} squad value`,
  ].filter((p) => p !== null);
  const [a, b] = [before.squad.slots, after.squad.slots];
  return {
    cost: parts.join(", ") || "no change in the figures",
    cameIn: Object.keys(b).filter((id) => !(id in a)), wentOut: Object.keys(a).filter((id) => !(id in b)),
  };
}

const ONE: Record<Line, string> = { DEF: "defender", MID: "midfielder", RUC: "ruck", FWD: "forward" };
const MANY: Record<Line, string> = { DEF: "defenders", MID: "midfielders", RUC: "rucks", FWD: "forwards" };

/** Why no full squad holds the players asked for, whether locked in ours or picked by the visitor. */
export function whyText(why: Impossible, names: Map<string, string>): string {
  switch (why.kind) {
    case "player":
      return `${why.ids.map((id) => names.get(id) ?? "a player").join(", ")} can't be picked.`;
    case "line":
      return `${why.locked} ${MANY[why.line]}, and only ${why.places + 1} fit (${why.places} and the utility).`;
    case "few":
      return `${why.left === 0 ? `no ${MANY[why.line]} are` : why.left === 1 ? `only 1 ${ONE[why.line]} is`
        : `only ${why.left} ${MANY[why.line]} are`} left to pick, and ${why.places} ${
        why.places === 1 ? "is" : "are"} needed.`;
    case "positions":
      return "the places left don't suit their positions.";
    case "cap":                                                // rounded up, as "$0k short" says nothing
      return `${money(Math.ceil(why.short / 1000) * 1000)} short, even with the cheapest players in the other places.`;
  }
}

const BY_ONE = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
/** "+3.1", "−0.4", "0.0": a change in points a round. */
export function signed(n: number): string {
  const text = Math.abs(n).toLocaleString("en-AU", BY_ONE);
  return text === "0.0" ? text : `${n > 0 ? "+" : "−"}${text}`;
}
