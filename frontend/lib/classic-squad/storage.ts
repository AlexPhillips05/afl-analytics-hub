// The Classic squad in localStorage, one key per season, validated on read like the draft state (lib/draft/storage.ts):
// anything invalid or of another version is dropped, with a notice.
import type { DraftNotice, KeyValueStore } from "@/lib/draft/storage";
import { emptyState, type SquadState, validAverage, validChance } from "@/lib/classic-squad/state";
import { LINES } from "@/lib/classic-squad/types";
import { SETTINGS } from "@/lib/classic-squad/value";
import { browserStore } from "@/lib/mock/storage";

export const squadKey = (season: number) => `btp-classic-squad-${season}`;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const isSlot = (v: unknown) => v === "UTIL" || LINES.some((l) => l === v);
const isEdit = (v: unknown) => isObject(v)
  && (v.average === undefined || validAverage(v.average)) && (v.chance === undefined || validChance(v.chance));

const isCaptains = (v: unknown) => isObject(v) && Object.values(v).every((c) => isObject(c)
  && [c.captain, c.vice].every((id) => id === undefined || typeof id === "string"));

const isEmergencies = (v: unknown) => isObject(v) && Object.values(v).every(isLines);
/** Line -> player. */
export const isLines = (v: unknown) => isObject(v)
  && Object.entries(v).every(([line, id]) => LINES.some((l) => l === line) && typeof id === "string");

export function isSquad(v: unknown): boolean {
  if (!isObject(v) || !isObject(v.slots)) return false;
  const slots = Object.values(v.slots);
  return slots.every(isSlot) && slots.filter((s) => s === "UTIL").length <= 1;
}

const isTeam = (v: unknown) => isObject(v) && isSquad(v) && Number.isInteger(v.round) && (v.round as number) >= 2
  && Number.isFinite(v.bank) && (v.bank as number) >= 0
  && (v.allowed === undefined || (Number.isInteger(v.allowed) && (v.allowed as number) >= 0));

/** The fields a team from Round 2 needs, where there are any. */
function areTeamFields({ team, bank, aside, hold = [], avoid = [] }: Record<string, unknown>): boolean {
  return (team === undefined || team === null || isTeam(team)) && (bank === undefined || Number.isFinite(bank))
    && (aside === undefined || aside === null || isSquad(aside))
    && isStrings(hold) && isStrings(avoid) && !hold.some((id) => avoid.includes(id));
}

export function parseSquad(v: unknown): SquadState | null {
  if (!isObject(v) || v.version !== 1 || !(v.mine === null || isSquad(v.mine))) return null;
  if (typeof v.setting !== "string" || !Object.keys(SETTINGS).includes(v.setting)) return null;
  if (!isStrings(v.locked) || !isStrings(v.out) || v.locked.some((id) => (v.out as string[]).includes(id))) return null;
  if (!isObject(v.edits) || !Object.values(v.edits).every(isEdit)) return null;
  if (!isObject(v.names) || !isStrings(Object.values(v.names))) return null;
  if (v.captains !== undefined && !isCaptains(v.captains)) return null;
  if (v.emergencies !== undefined && !isEmergencies(v.emergencies)) return null;
  if (!areTeamFields(v)) return null;
  // Saved before these could be chosen: none.
  const { captains, emergencies, team, bank, aside, hold, avoid } = emptyState;
  return { captains, emergencies, team, bank, aside, hold, avoid, ...v } as SquadState;
}

export function readSquad(season: number, store: KeyValueStore | null = browserStore()):
  { state: SquadState; notice: DraftNotice } {
  if (store === null) return { state: emptyState, notice: "unavailable" };
  const text = store.getItem(squadKey(season));
  if (text === null) return { state: emptyState, notice: "none" };
  try {
    const state = parseSquad(JSON.parse(text));
    return state === null ? { state: emptyState, notice: "reset" } : { state, notice: "none" };
  } catch {
    return { state: emptyState, notice: "reset" };
  }
}

/** False when it couldn't be saved (private mode, full storage). */
export function writeSquad(season: number, state: SquadState, store: KeyValueStore | null = browserStore()): boolean {
  if (store === null) return false;
  try {
    store.setItem(squadKey(season), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
