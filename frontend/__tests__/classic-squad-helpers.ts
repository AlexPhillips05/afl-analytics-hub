import highsLoader from "highs";

import type { Highs } from "@/lib/classic-squad/solve";
import type { Game, Line, Rules, SquadInputs, SquadPlayer } from "@/lib/classic-squad/types";

export const loadHighs = async () => (await highsLoader()) as unknown as Highs;

export const RULES: Rules = {
  cap: 18_400_000, squad: { DEF: 8, MID: 10, RUC: 3, FWD: 8 }, field: { DEF: 6, MID: 8, RUC: 2, FWD: 6 },
  byeRounds: [], byeBest: 18,
};
/** One on field in each line, a bench defender and midfielder, and the utility: seven players. */
export const SMALL: Rules = {
  ...RULES, cap: 4_200_000, squad: { DEF: 2, MID: 2, RUC: 1, FWD: 1 }, field: { DEF: 1, MID: 1, RUC: 1, FWD: 1 },
};

/** mulberry32: a seeded generator that doesn't overflow or repeat soon. */
export function random(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function player(id: string, positions: Line[], price: number, score: number, over: Partial<SquadPlayer> = {},
                       chance = 1, rounds = 3): SquadPlayer {
  const games = Array.from({ length: rounds }, (): Game => ({ chance, score }));
  return { id, positions, price, gain: 0, games, ...over };
}

/** `n` random players; about a fifth have two positions. Eight rounds: money counts from the seventh. */
export function pool(n: number, seed: number, rules: Rules, rounds = 8): SquadInputs {
  const r = random(seed);
  const lines: Line[] = ["DEF", "MID", "RUC", "FWD"];
  const players = Array.from({ length: n }, (_, i) => {
    const line = lines[i % 4];
    const score = 20 + 90 * r();
    const positions = i % 4 !== 2 && r() < 0.25 ? [line, lines[(i + 1) % 4]] : [line];
    return player(`p${String(i).padStart(3, "0")}`, positions, Math.round(score * 8 + 120 * r()) * 1000, score,
      { gain: Math.round(100 * (r() - 0.5)) * 1000 }, 0.4 + 0.6 * r(), rounds);
  });
  return { rules, rounds: Array.from({ length: rounds }, (_, i) => i + 1), magic: 10_000, players };
}
