// Draft state in localStorage, one key per season. Read values are validated: anything invalid or of an unknown
// version is dropped (with a notice). Without localStorage (private mode, full storage) the draft works for the
// session and says its marks won't be saved.
import { isDraftPosition } from "@/lib/draft/vorp";
import { emptyDraft, type DraftState } from "@/lib/draft/types";

export type KeyValueStore = Pick<Storage, "getItem" | "setItem">;
export type DraftNotice = "none" | "reset" | "unavailable";

export const draftKey = (season: number) => `btp-fantasy-draft-${season}`;

function browserStore(): KeyValueStore | null {
  try {
    const store = window.localStorage;
    store.getItem("btp-probe");
    return store;
  } catch {
    return null;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function parseDraft(value: unknown): DraftState | null {
  if (!isObject(value) || value.version !== 1 || typeof value.chosen !== "boolean") return null;
  const { picks, settings, rankings } = value;
  if (!Array.isArray(picks) || !picks.every((p) => isObject(p) && typeof p.player_id === "string"
    && (p.kind === "taken" || p.kind === "drafted") && (p.name === undefined || typeof p.name === "string")
    && (p.pin === undefined || p.pin === "BENCH" || p.pin === "FLEX" || (typeof p.pin === "string" && isDraftPosition(p.pin))))) {
    return null;
  }
  if (!isObject(settings) || !["model", "yours", "list"].includes(settings.source as string)
    || !["fill", "leave"].includes(settings.missing as string)
    || typeof settings.showTaken !== "boolean") {
    return null;
  }
  if (rankings !== null) {
    if (!isObject(rankings) || typeof rankings.fileName !== "string" || typeof rankings.importedAt !== "string"
      || !isObject(rankings.rows)) return null;
    for (const r of Object.values(rankings.rows)) {
      if (!isObject(r) || !isNumber(r.avg) || (r.games !== undefined && !isNumber(r.games))) return null;
    }
  }
  return value as DraftState;
}

export function readDraft(season: number, store: KeyValueStore | null = browserStore()):
  { state: DraftState; notice: DraftNotice } {
  if (store === null) return { state: emptyDraft(), notice: "unavailable" };
  const text = store.getItem(draftKey(season));
  if (text === null) return { state: emptyDraft(), notice: "none" };
  try {
    const state = parseDraft(JSON.parse(text));
    return state === null ? { state: emptyDraft(), notice: "reset" } : { state, notice: "none" };
  } catch {
    return { state: emptyDraft(), notice: "reset" };
  }
}

export function writeDraft(season: number, state: DraftState, store: KeyValueStore | null = browserStore()): boolean {
  if (store === null) return false;
  try {
    store.setItem(draftKey(season), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
