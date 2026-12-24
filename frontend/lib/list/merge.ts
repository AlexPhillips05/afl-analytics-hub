// A saved list against today's board: board players it lacks are appended (model-average order) and reported as
// added; players no longer on the board stay (the page greys them); names refresh from the board. Pure.
import type { FantasyPlayerRow } from "@/lib/api";
import { seedEntries } from "@/lib/list/seed";
import type { ListEntry } from "@/lib/list/types";

export function mergeWithBoard(entries: ListEntry[], rows: FantasyPlayerRow[]): { entries: ListEntry[]; added: string[] } {
  const nameOf = new Map(rows.map((r) => [r.player_id, r.name]));
  const have = new Set(entries.flatMap((e) => (e.kind === "player" ? [e.id] : [])));
  const kept = entries.map((e) => (e.kind === "player" && nameOf.has(e.id) ? { ...e, name: nameOf.get(e.id)! } : e));
  const extra = seedEntries(rows.filter((r) => !have.has(r.player_id)), "avg");
  return { entries: [...kept, ...extra], added: extra.flatMap((e) => (e.kind === "player" ? [e.id] : [])) };
}
