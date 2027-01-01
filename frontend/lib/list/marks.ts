// The user's own "hot" and "cold" marks on players in the pre-draft list: notes only, never part of an order or a number.
// Kept on the list's entries, so they move, undo, save and export with it. Pure.
import type { ListEntry, Mark } from "@/lib/list/types";

export const MARK_LABELS: Record<Mark, string> = { hot: "Hot", cold: "Cold" };
export const isMark = (v: unknown): v is Mark => v === "hot" || v === "cold";

type Player = Extract<ListEntry, { kind: "player" }>;
function marked(e: Player, mark: Mark | undefined): Player {
  const plain: Player = { kind: "player", id: e.id, name: e.name };
  return mark ? { ...plain, mark } : plain;
}

/** Mark a player, or clear the mark when he already has it. */
export function toggleMark(entries: ListEntry[], id: string, mark: Mark): ListEntry[] {
  return entries.map((e) => (e.kind === "player" && e.id === id ? marked(e, e.mark === mark ? undefined : mark) : e));
}

export const marksOf = (entries: ListEntry[]): Map<string, Mark> =>
  new Map(entries.flatMap((e) => (e.kind === "player" && e.mark ? [[e.id, e.mark] as const] : [])));

/** `entries` wearing exactly `marks` (a new order keeps the marks of the old one). */
export const withMarks = (entries: ListEntry[], marks: ReadonlyMap<string, Mark>): ListEntry[] =>
  entries.map((e) => (e.kind === "player" && e.mark !== marks.get(e.id) ? marked(e, marks.get(e.id)) : e));
