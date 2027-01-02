// Each line's emergency: the interchange player who comes on for a team-mate in his line who gets under half the game.
// Pure.
import { type Line, LINES, type Slot } from "@/lib/classic-squad/types";

/** Under this share of the game (per cent) an on-field player can be replaced by his line's emergency. */
export const SHORT_GAME = 50;
/** Line -> player. */
export type Emergencies = Partial<Record<Line, string>>;
export const isShort = (ground: number | null) => ground !== null && ground < SHORT_GAME;

/** One emergency a line, from those not on field: the one chosen, else the first who can. `spare`: best first. The
 * utility can be any line's he has a position for, but only one line's. */
export function emergencies(spare: { id: string; slot: Slot; positions: Line[] }[], chosen: Emergencies = {}): Emergencies {
  const can = (line: Line) => spare.filter((m) => m.slot === line || (m.slot === "UTIL" && m.positions.includes(line)));
  const out: Emergencies = {};
  for (const line of LINES) {
    const his = can(line).find((m) => m.id === chosen[line] && !Object.values(out).includes(m.id));
    if (his) out[line] = his.id;
  }
  for (const line of LINES) {
    out[line] ??= can(line).find((m) => !Object.values(out).includes(m.id))?.id;
    if (out[line] === undefined) delete out[line];
  }
  return out;
}
