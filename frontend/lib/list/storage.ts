// The pre-draft list in localStorage, one key per season, validated on read like the draft state (lib/draft/storage.ts).
import { type DraftNotice, type KeyValueStore } from "@/lib/draft/storage";
import { isMark } from "@/lib/list/marks";
import { LIST_SOURCES } from "@/lib/list/seed";
import type { ListEntry, PreDraftList } from "@/lib/list/types";

export const listKey = (season: number) => `btp-fantasy-list-${season}`;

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
const isEntry = (e: unknown): e is ListEntry => isObject(e) && (
  (e.kind === "player" && typeof e.id === "string" && typeof e.name === "string")
  || (e.kind === "tier" && typeof e.key === "string"));

export function parseList(value: unknown, season?: number): PreDraftList | null {
  if (!isObject(value) || value.version !== 1 || typeof value.season !== "number"
    || (season !== undefined && value.season !== season) || typeof value.updatedAt !== "string"
    || !LIST_SOURCES.includes(value.source as never) || !Array.isArray(value.entries) || !value.entries.every(isEntry)) {
    return null;
  }
  const ids = (value.entries as ListEntry[]).map((e) => (e.kind === "player" ? e.id : `tier:${e.key}`));
  if (new Set(ids).size !== ids.length) return null;
  // An unknown mark is dropped, never a reason to lose the list.
  const entries = (value.entries as ListEntry[]).map((e) => {
    if (e.kind === "tier" || e.mark === undefined || isMark(e.mark)) return e;
    return { kind: e.kind, id: e.id, name: e.name };
  });
  return { ...(value as PreDraftList), entries };
}

export function readList(season: number, store: KeyValueStore | null = browserStore()):
  { list: PreDraftList | null; notice: DraftNotice } {
  if (store === null) return { list: null, notice: "unavailable" };
  const text = store.getItem(listKey(season));
  if (text === null) return { list: null, notice: "none" };
  try {
    const list = parseList(JSON.parse(text), season);
    return list === null ? { list: null, notice: "reset" } : { list, notice: "none" };
  } catch {
    return { list: null, notice: "reset" };
  }
}

export function writeList(season: number, list: PreDraftList, store: KeyValueStore | null = browserStore()): boolean {
  if (store === null) return false;
  try {
    store.setItem(listKey(season), JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
