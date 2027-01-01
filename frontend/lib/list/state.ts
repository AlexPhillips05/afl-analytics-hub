// The list page's state: entries, the source they were seeded from, whether it has been changed (only then is it
// saved), the players appended as new on load, and up to 20 undo steps. Pure.
import type { FantasyPlayerRow } from "@/lib/api";
import { marksOf, toggleMark, withMarks } from "@/lib/list/marks";
import { mergeWithBoard } from "@/lib/list/merge";
import { addTierAfter, moveById, moveToRank, normaliseTiers, removeEntry } from "@/lib/list/moves";
import { seedEntries } from "@/lib/list/seed";
import type { ListEntry, ListSource, Mark, PreDraftList } from "@/lib/list/types";

export const UNDO_LIMIT = 20;
type Snapshot = { entries: ListEntry[]; source: ListSource };
export type ListState = { entries: ListEntry[]; source: ListSource; saved: boolean; added: string[]; past: Snapshot[] };
export type ListAction =
  | { type: "load"; list: PreDraftList | null; rows: FantasyPlayerRow[] }
  | { type: "move"; activeId: string; overId: string }
  | { type: "toRank"; playerId: string; rank: number; onBoard: (id: string) => boolean }
  | { type: "addTier"; afterId: string; key: string }
  /** Hot or cold; the same mark again clears it. */
  | { type: "mark"; id: string; mark: Mark }
  | { type: "remove"; id: string }
  | { type: "reseed"; source: ListSource; rows: FantasyPlayerRow[] }
  /** A list from a file (lib/list/csv-import.ts); board players it lacks are appended and flagged New. */
  | { type: "import"; entries: ListEntry[]; rows: FantasyPlayerRow[] }
  | { type: "undo" };

export const initialListState = (): ListState => ({ entries: [], source: "avg", saved: false, added: [], past: [] });

function change(state: ListState, entries: ListEntry[], source = state.source): ListState {
  const next = normaliseTiers(entries);
  if (source === state.source && next.length === state.entries.length && next.every((e, i) => e === state.entries[i])) {
    return state;
  }
  const past = [...state.past, { entries: state.entries, source: state.source }].slice(-UNDO_LIMIT);
  return { entries: next, source, saved: true, added: [], past };
}

export function listReducer(state: ListState, action: ListAction): ListState {
  switch (action.type) {
    case "load": {
      if (action.list === null) return { ...initialListState(), entries: seedEntries(action.rows, "avg") };
      const { entries, added } = mergeWithBoard(action.list.entries, action.rows);
      return { entries, source: action.list.source, saved: true, added, past: [] };
    }
    case "move": return change(state, moveById(state.entries, action.activeId, action.overId));
    case "toRank": return change(state, moveToRank(state.entries, action.playerId, action.rank, action.onBoard));
    case "addTier": return change(state, addTierAfter(state.entries, action.afterId, action.key));
    // A note, not a move: the "New" tags stay.
    case "mark": return { ...change(state, toggleMark(state.entries, action.id, action.mark)), added: state.added };
    case "remove": return change(state, removeEntry(state.entries, action.id));
    case "reseed": return change(state,
      withMarks(seedEntries(action.rows, action.source), marksOf(state.entries)), action.source);
    case "import": {
      const { entries, added } = mergeWithBoard(action.entries, action.rows);
      const next = change(state, entries);
      return next === state ? state : { ...next, added };
    }
    case "undo": {
      const last = state.past.at(-1);
      if (!last) return state;
      return { ...state, ...last, saved: true, added: [], past: state.past.slice(0, -1) };
    }
  }
}

export const toSaved = (state: ListState, season: number): PreDraftList => ({
  version: 1, season, entries: state.entries, source: state.source, updatedAt: new Date().toISOString(),
});
