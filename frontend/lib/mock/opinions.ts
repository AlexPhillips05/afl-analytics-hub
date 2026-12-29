// Each computer team's own view of the market order, fixed when the draft starts: the only randomness in the mock
// draft (a difficulty setting would change these constants). Lower scores are picked first. Pure, from the seed.
import { DRAFT_POSITIONS, isDraftPosition } from "@/lib/draft/vorp";
import type { MockPlayer } from "@/lib/mock/types";

export const NOISE_LIMIT = 2.5;
/** Each team's liking for a position: a factor on its scores, 1 ± LEAN. */
export const LEAN = 0.08;
/** How far one team's view of a player typically strays from his market rank, in places. */
export const spread = (rank: number): number => 1 + 0.2 * rank;

/** mulberry32: a small seeded generator of numbers in [0, 1). */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A standard normal draw limited to ±NOISE_LIMIT. */
function noise(next: () => number): number {
  const z = Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return Math.max(-NOISE_LIMIT, Math.min(NOISE_LIMIT, z));
}

/** scores[team].get(player id), for every team (the user's seat too, unused) and player. */
export function opinions(market: MockPlayer[], teams: number, seed: number): Map<string, number>[] {
  const next = random(seed);
  return Array.from({ length: teams }, () => {
    const lean = Object.fromEntries(DRAFT_POSITIONS.map((p) => [p, 1 - LEAN + 2 * LEAN * next()]));
    return new Map(market.map((player, i) => {
      const rank = i + 1;
      const leans = player.positions.filter(isDraftPosition).map((p) => lean[p]);
      return [player.id, (rank + noise(next) * spread(rank)) * (leans.length > 0 ? Math.min(...leans) : 1)];
    }));
  });
}
