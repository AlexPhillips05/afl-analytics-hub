// The Classic squad solver's shapes (spec 2027-01-01-fantasy-classic-squad). Pure.
export const LINES = ["DEF", "MID", "RUC", "FWD"] as const;
export type Line = (typeof LINES)[number];
/** Where a player sits: his line, on field or on the bench (first or second in), or the utility. */
export type Slot = Line | "UTIL";

export type Rules = {
  cap: number;
  squad: Record<Line, number>;     // in the line, bench included
  field: Record<Line, number>;     // of them on field
  byeRounds: number[];             // rounds when only the best `byeBest` scores count
  byeBest: number;
};

/** Rounds the expected price change covers: `gain` is his price after the sixth round to come, less his price now. */
export const AHEAD = 6;

/** One player's game in a round; null on a bye. `score`: what he is expected to score if he plays. */
export type Game = { chance: number; score: number } | null;

export type SquadPlayer = {
  id: string;
  positions: Line[];
  price: number;
  games: Game[];                   // one per SquadInputs.rounds
  gain: number;                    // expected price change over the next AHEAD rounds, in dollars
};

export type SquadInputs = {
  rules: Rules;
  rounds: number[];                // rounds still to play, in order
  magic: number;                   // dollars per point of average, now
  players: SquadPlayer[];
};

/** Points now against money later. `money`: 1 counts a dollar at what it should buy. `elite`: the share of an elite
 * player's price change that counts, as he is rarely sold. */
export type Setting = { money: number; elite: number };

export type Squad = { slots: Record<string, Slot> };      // player id -> slot
