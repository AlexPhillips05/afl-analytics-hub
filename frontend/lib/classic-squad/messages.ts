// What the page asks the solver, and what comes back. The types only, so the page doesn't load the solver.
import type { Impossible, Limits } from "@/lib/classic-squad/solve";
import type { Alternative, Change } from "@/lib/classic-squad/swaps";
import type { Best } from "@/lib/classic-squad/tidy";
import type { TradeAsk, Trades } from "@/lib/classic-squad/trades";
import type { Setting, Squad, SquadInputs } from "@/lib/classic-squad/types";

export type Ask =
  // Our squad, or "Fill the rest" (locked: the visitor's players).
  // `quick`: soon, but "improve" may still beat it; then ask "better" for one it can't.
  | { kind: "solve"; inputs: SquadInputs; setting: Setting; limits: Limits; quick?: boolean }
  | { kind: "better"; inputs: SquadInputs; squad: Squad; setting: Setting; limits: Limits }
  | { kind: "improve"; inputs: SquadInputs; squad: Squad; setting: Setting; limits: Limits }
  | { kind: "trades"; inputs: SquadInputs; squad: Squad; setting: Setting; ask: TradeAsk; limits: Limits }
  | { kind: "arrange"; inputs: SquadInputs; squad: Squad; setting: Setting }
  | { kind: "swaps"; inputs: SquadInputs; squad: Squad; setting: Setting; out: string[]; locked: string[] }
  | { kind: "alternatives"; inputs: SquadInputs; squad: Squad; setting: Setting; id: string; out: string[] };

/** `load`: the solver couldn't be started, or broke; asking again starts a new one. */
export type Answer =
  // `cut`: "better", "improve" or "trades" ran out of time, so there may still be a better one.
  | { squad: Squad; cut?: boolean }
  | { impossible: Impossible }
  | { changes: Change[]; cut?: boolean }
  | { trades: Trades; cut?: boolean }
  | { alternatives: Alternative[] }
  | { swaps: Record<string, Best | null> }
  | { failed: "timeout" | "load" };
