// Changes to a list's entries. Every function returns a new array (or the same one when nothing changes). Pure.
import { entryId, type ListEntry } from "@/lib/list/types";

/** Move `activeId` to `overId`'s slot; the entries between shift by one. Works for filtered views too: the moved
 * player takes the overall slot of the visible row he lands on. */
export function moveById(entries: ListEntry[], activeId: string, overId: string): ListEntry[] {
  const from = entries.findIndex((e) => entryId(e) === activeId);
  const to = entries.findIndex((e) => entryId(e) === overId);
  if (from < 0 || to < 0 || from === to) return entries;
  const out = [...entries];
  const [moved] = out.splice(from, 1);
  out.splice(to, 0, moved);
  return out;
}

/** Move a player to an overall rank (on-board players counted, clamped to 1..N): just before the player now at that
 * rank, so he joins that player's tier; past the end, just after the last on-board player. */
export function moveToRank(entries: ListEntry[], playerId: string, rank: number,
  onBoard: (id: string) => boolean): ListEntry[] {
  const from = entries.findIndex((e) => e.kind === "player" && e.id === playerId);
  if (from < 0 || !onBoard(playerId) || !Number.isFinite(rank)) return entries;
  const moved = entries[from];
  const rest = entries.filter((_, i) => i !== from);
  const board = rest.flatMap((e, i) => (e.kind === "player" && onBoard(e.id) ? [i] : []));
  const target = Math.min(Math.max(Math.round(rank), 1), board.length + 1);
  const current = entries.flatMap((e) => (e.kind === "player" && onBoard(e.id) ? [e.id] : [])).indexOf(playerId) + 1;
  if (target === current) return entries;
  const at = target <= board.length ? board[target - 1] : (board.at(-1) ?? -1) + 1;
  const out = [...rest];
  out.splice(at, 0, moved);
  return out.every((e, i) => e === entries[i]) ? entries : out;
}

export function addTierAfter(entries: ListEntry[], afterId: string, key: string): ListEntry[] {
  const at = entries.findIndex((e) => entryId(e) === afterId);
  if (at < 0) return entries;
  return [...entries.slice(0, at + 1), { kind: "tier", key }, ...entries.slice(at + 1)];
}

export function removeEntry(entries: ListEntry[], id: string): ListEntry[] {
  const out = entries.filter((e) => entryId(e) !== id);
  return out.length === entries.length ? entries : out;
}

/** No tier break first, last or straight after another. */
export function normaliseTiers(entries: ListEntry[]): ListEntry[] {
  const out: ListEntry[] = [];
  for (const e of entries) {
    if (e.kind === "tier" && (out.length === 0 || out.at(-1)!.kind === "tier")) continue;
    out.push(e);
  }
  while (out.length > 0 && out.at(-1)!.kind === "tier") out.pop();
  return out;
}
