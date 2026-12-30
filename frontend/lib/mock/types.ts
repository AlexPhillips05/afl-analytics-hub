// The mock draft's saved state: one draft per season in localStorage (lib/mock/storage.ts). The market order is copied
// in at the start, so a data update mid-draft can't change how the computer teams pick.
import type { AdpPlatform } from "@/lib/adp";
import type { SlotGroup } from "@/lib/draft/types";

/** A player as he was when the draft started; `positions` in AFL Fantasy's order. */
export type MockPlayer = { id: string; name: string; team: string; positions: string[] };
export type MockOrder = "market" | AdpPlatform;
export type MockTimer = 0 | 30 | 60 | 90;
export type MockLeague = {
  leagueSize: number; def: number; mid: number; ruc: number; fwd: number; flex: number; bench: number;
  basis: "round" | "game";
};
export type MockDraft = {
  version: 1;
  id: string;
  season: number;
  seed: number;
  startedAt: string;
  league: MockLeague;
  /** The user's team, 0-based. */
  userTeam: number;
  order: MockOrder;
  timer: MockTimer;
  /** Every board player, first pick first. */
  market: MockPlayer[];
  /** Player ids in pick order; the team follows from the pick number (order.ts). */
  picks: string[];
  queue: string[];
  /** Slots the user has chosen for their own players (pins.ts); the rest place themselves. */
  pins?: Record<string, SlotGroup>;
};

/** Setup's choices, remembered between drafts; the room reads its speed and layout. `position` is 1-based. */
export type PickNumbers = "round" | "overall";
/** How the room's player list can open; its own Sort by has more. */
export const START_SORTS = ["market", "list", "avg", "vorp"] as const;
export type StartSort = (typeof START_SORTS)[number];
export type MockSetup = {
  league: MockLeague; position: number | "random"; order: MockOrder; timer: MockTimer;
  speed: "slow" | "normal" | "fast"; layout: "side" | "top";
  /** How picks are numbered: "2.8" (absent too) or "#18". */
  numbers?: PickNumbers;
  /** The draft room's sounds; on unless switched off. */
  sound?: boolean;
  /** Byes beside the players left to draft; off unless switched on. */
  byes?: boolean;
  /** The player list's order when the room opens; market order if absent, or with no pre-draft list for "list". */
  sort?: StartSort;
};
export const TIMERS: readonly MockTimer[] = [0, 30, 60, 90];
/** Milliseconds per computer pick. */
export const SPEEDS = { slow: 2000, normal: 1000, fast: 300 } as const;
/** A new draft holds its first pick this long: the siren (public/sounds/siren.mp3, 3.55 s), heard or not. */
export const SIREN_MS = 3600;
export const DEFAULT_SETUP: MockSetup = {
  league: { leagueSize: 10, def: 2, mid: 3, ruc: 1, fwd: 2, flex: 0, bench: 4, basis: "round" },
  position: "random", order: "market", timer: 0, speed: "normal", layout: "side",
};

export const roundsOf = (l: MockLeague): number => l.def + l.mid + l.ruc + l.fwd + l.flex + l.bench;
export const totalPicks = (l: MockLeague): number => roundsOf(l) * l.leagueSize;
export const isFinished = (d: MockDraft): boolean => d.picks.length >= totalPicks(d.league);
