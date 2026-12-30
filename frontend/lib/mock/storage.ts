// The mock draft in localStorage: one draft per season, setup's choices, and which tab holds the draft. Validated on
// read like the other saved state (lib/draft/storage.ts); anything invalid counts as nothing saved.
import { ADP_PLATFORMS } from "@/lib/adp";
import type { KeyValueStore } from "@/lib/draft/storage";
import type { SlotGroup } from "@/lib/draft/types";
import { FANTASY_LIMITS } from "@/lib/fantasy";
import {
  DEFAULT_SETUP, type MockDraft, type MockLeague, type MockSetup, roundsOf, SPEEDS, START_SORTS, TIMERS, totalPicks,
} from "@/lib/mock/types";

export const mockKey = (season: number) => `btp-mock-draft-${season}`;
export const SETUP_KEY = "btp-mock-draft-setup";
export const OWNER_KEY = "btp-mock-draft-owner";

function browserStorage(): Storage | null {
  try {
    const store = window.localStorage;
    store.getItem("btp-probe");
    return store;
  } catch {
    return null;
  }
}

export const browserStore = (): KeyValueStore | null => browserStorage();

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const GROUPS: readonly SlotGroup[] = ["DEF", "MID", "RUC", "FWD", "FLEX", "BENCH"];
const isOrder = (v: unknown) => v === "market" || ADP_PLATFORMS.some((p) => p.id === v);

function isLeague(v: unknown): v is MockLeague {
  return isObject(v) && (v.basis === "round" || v.basis === "game")
    && (Object.keys(FANTASY_LIMITS) as (keyof typeof FANTASY_LIMITS)[]).every((key) => {
      const n = v[key], { min, max, step } = FANTASY_LIMITS[key];
      return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max && (n - min) % step === 0;
    });
}

export function parseMock(v: unknown, season: number): MockDraft | null {
  if (!isObject(v) || v.version !== 1 || v.season !== season || typeof v.id !== "string" || typeof v.seed !== "number"
    || typeof v.startedAt !== "string" || !isLeague(v.league) || !isOrder(v.order) || !TIMERS.includes(v.timer as never)
    || !Number.isInteger(v.userTeam) || (v.userTeam as number) < 0 || (v.userTeam as number) >= v.league.leagueSize
    || !isStrings(v.picks) || !isStrings(v.queue) || !Array.isArray(v.market)) return null;
  if (!v.market.every((p) => isObject(p) && typeof p.id === "string" && typeof p.name === "string"
    && typeof p.team === "string" && isStrings(p.positions))) return null;
  const ids = new Set(v.market.map((p) => p.id as string));
  if (ids.size !== v.market.length || new Set(v.picks).size !== v.picks.length || !v.picks.every((id) => ids.has(id))
    || !v.queue.every((id) => ids.has(id)) || v.picks.length > totalPicks(v.league) || roundsOf(v.league) === 0) return null;
  if (v.pins !== undefined && !(isObject(v.pins)
    && Object.entries(v.pins).every(([id, g]) => ids.has(id) && GROUPS.includes(g as SlotGroup)))) return null;
  return v as MockDraft;
}

export function parseSetup(v: unknown): MockSetup | null {
  if (!isObject(v) || !isLeague(v.league) || !isOrder(v.order) || !TIMERS.includes(v.timer as never)
    || typeof v.speed !== "string" || !(v.speed in SPEEDS) || (v.layout !== "side" && v.layout !== "top")
    || (v.numbers !== undefined && v.numbers !== "round" && v.numbers !== "overall")
    || (v.sound !== undefined && typeof v.sound !== "boolean")
    || (v.byes !== undefined && typeof v.byes !== "boolean")
    || (v.sort !== undefined && !START_SORTS.includes(v.sort as never))
    || !(v.position === "random" || (Number.isInteger(v.position) && (v.position as number) >= 1
      && (v.position as number) <= v.league.leagueSize))) return null;
  return v as MockSetup;
}

function read(store: KeyValueStore | null, key: string): unknown {
  try {
    const text = store?.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}
function write(store: KeyValueStore | null, key: string, value: unknown): boolean {
  try {
    store?.setItem(key, JSON.stringify(value));
    return store !== null;
  } catch {
    return false;
  }
}

export const readMock = (season: number, store = browserStore()) => parseMock(read(store, mockKey(season)), season);
export const writeMock = (draft: MockDraft, store = browserStore()) => write(store, mockKey(draft.season), draft);
/** Forget the season's draft; false if the browser wouldn't. */
export function deleteMock(season: number, store: Pick<Storage, "removeItem"> | null = browserStorage()): boolean {
  try {
    store?.removeItem(mockKey(season));
    return store !== null;
  } catch {
    return false;
  }
}
export const readSetup = (store = browserStore()): MockSetup => parseSetup(read(store, SETUP_KEY)) ?? DEFAULT_SETUP;
export const writeSetup = (setup: MockSetup, store = browserStore()) => write(store, SETUP_KEY, setup);
/** Make this tab the one that may change the draft; every other open room hears of it by a storage event. */
export const claim = (tab: string, store = browserStore()) => write(store, OWNER_KEY, tab);
