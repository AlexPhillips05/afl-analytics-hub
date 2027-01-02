// The squad this browser had going into each round, so a round played can be looked back on with the players of the
// time. Written while the round is still to come; the last one written before its first bounce stays.
import type { Slot } from "@/lib/classic-squad/types";
import type { KeyValueStore } from "@/lib/draft/storage";
import type { Emergencies } from "@/lib/classic-squad/emergencies";
import { isLines, isSquad } from "@/lib/classic-squad/storage";
import { browserStore } from "@/lib/mock/storage";

export type Kept = { slots: Record<string, Slot>; captain?: string; vice?: string; emergencies?: Emergencies };

export const keptKey = (season: number) => `btp-classic-rounds-${season}`;
const isId = (v: unknown) => v === undefined || typeof v === "string";

/** By round; anything that can't be read is left out. */
export function readKept(season: number, store: KeyValueStore | null = browserStore()): Record<string, Kept> {
  try {
    const all: unknown = JSON.parse(store?.getItem(keptKey(season)) ?? "{}");
    if (typeof all !== "object" || all === null) return {};
    return Object.fromEntries(Object.entries(all).filter(([, k]) => isSquad(k) && isId(k.captain) && isId(k.vice)
      && (k.emergencies === undefined || isLines(k.emergencies))));
  } catch {
    return {};
  }
}

export function keep(season: number, round: number, squad: Kept, store: KeyValueStore | null = browserStore()): void {
  try {
    store?.setItem(keptKey(season), JSON.stringify({ ...readKept(season, store), [round]: squad }));
  } catch { /* not saving */ }
}
