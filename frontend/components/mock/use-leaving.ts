"use client";

import { useEffect, useState } from "react";

import { teamAt } from "@/lib/mock/order";
import type { MockDraft } from "@/lib/mock/types";

/** How long a drafted player's row stays in a list: held, then folding shut (`row-leave` in globals.css). */
export const LEAVE_MS = 1000;
/** A row on its way out: who took him, and `at`, its place in the list just before. */
export type Leaving<T> = { row: T; id: string; team: number; at: number; batch: number };

/**
 * The rows of a list of undrafted players that were just drafted, for as long as they take to go. `rows` is the list as
 * `draft` leaves it (the same array until something changes); `idOf` a row's player.
 */
export function useLeaving<T>(draft: MockDraft, rows: T[], idOf: (row: T) => string): Leaving<T>[] {
  const [leaving, setLeaving] = useState<Leaving<T>[]>([]);
  const [seen, setSeen] = useState({ id: draft.id, picks: draft.picks, rows });
  // While rendering, not in an effect: otherwise a drafted player's row would blink out before it came back to leave.
  if (seen.picks !== draft.picks || seen.id !== draft.id || seen.rows !== rows) {
    if (seen.picks !== draft.picks || seen.id !== draft.id) {
      const before = seen.picks.length;
      const onward = seen.id === draft.id && draft.picks.length > before && seen.picks.every((id, i) => draft.picks[i] === id);
      const taken = new Map(draft.picks.slice(before).map((id, i) => [id, teamAt(before + i, draft.league.leagueSize)]));
      setLeaving(!onward ? [] : [...leaving, ...seen.rows.flatMap((row, at) => {
        const id = idOf(row), team = taken.get(id);
        return team === undefined ? [] : [{ row, id, team, at, batch: draft.picks.length }];
      })]);
    }
    setSeen({ id: draft.id, picks: draft.picks, rows });
  }

  // Each pick's rows go on their own time, however fast the next pick comes, so the timers aren't cancelled.
  const batch = draft.picks.length;
  useEffect(() => {
    window.setTimeout(() => setLeaving((l) => (l.some((x) => x.batch === batch) ? l.filter((x) => x.batch !== batch) : l)), LEAVE_MS);
  }, [batch]);
  return leaving;
}

/** `rows` with the leaving ones back in their places: the latest to go first, as each was placed without those before it. */
export function withLeaving<T>(rows: T[], leaving: Leaving<T>[]): T[] {
  const all = [...rows];
  for (const l of [...leaving].sort((a, b) => b.batch - a.batch || a.at - b.at)) all.splice(l.at, 0, l.row);
  return all;
}
