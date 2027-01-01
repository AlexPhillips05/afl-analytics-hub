// A pre-draft list from a CSV: the list's own export (a round trip gives the same order and tier breaks back) or any
// file with a player column. Order = row order; a tier break wherever the `tier` number goes up; names matched as
// draft mode's import does (accents, punctuation, case), a team column to separate same-name players. Rows it can't
// place are skipped and listed, never fatal. Pure.
import type { FantasyPlayerRow } from "@/lib/api";
import { parseCsv } from "@/lib/draft/csv";
import { normaliseName, teamKey } from "@/lib/draft/csv-import";
import { isMark } from "@/lib/list/marks";
import type { ListEntry } from "@/lib/list/types";

export type ListSkipped = { line: number; player: string; reason: string };
export type ListImport =
  /** `hasMarks`: the file has a mark column (hot / cold), so its marks replace the list's. */
  | { ok: true; entries: ListEntry[]; matched: number; skipped: ListSkipped[]; hasMarks: boolean }
  | { ok: false; error: string };

const HEADERS = { player: ["player", "name", "player name"], team: ["team", "club"], tier: ["tier"], mark: ["mark"] };

export function importList(text: string, board: Pick<FantasyPlayerRow, "player_id" | "name" | "team">[]): ListImport {
  const table = parseCsv(text);
  if (table.length === 0) return { ok: false, error: "The file is empty." };
  const head = table[0].map(normaliseName);
  const col = (names: string[]) => head.findIndex((h) => names.includes(h));
  const at = { player: col(HEADERS.player), team: col(HEADERS.team), tier: col(HEADERS.tier), mark: col(HEADERS.mark) };
  if (at.player < 0) return { ok: false, error: "The file needs a player (or name) column." };

  const byName = new Map<string, typeof board>();
  for (const p of board) byName.set(normaliseName(p.name), [...(byName.get(normaliseName(p.name)) ?? []), p]);

  const entries: ListEntry[] = [];
  const skipped: ListSkipped[] = [];
  const lineOf = new Map<string, number>();
  let lastTier: number | null = null;
  table.slice(1).forEach((cells, k) => {
    const line = k + 2;
    const player = (cells[at.player] ?? "").trim();
    const skip = (reason: string) => skipped.push({ line, player, reason });
    if (!player) return skip("no player name");
    const teamText = at.team >= 0 ? (cells[at.team] ?? "").trim() : "";
    const team = teamText ? teamKey(teamText) : null;
    const same = byName.get(normaliseName(player)) ?? [];
    const matches = same.length > 1 && team !== null ? same.filter((p) => p.team === team) : same;
    if (matches.length === 0) return skip("not on this season's board");
    if (matches.length > 1) return skip(`${matches.length} players with this name: add their club`);
    const match = matches[0];
    const earlier = lineOf.get(match.player_id);
    if (earlier !== undefined) return skip(`already on row ${earlier}`);
    lineOf.set(match.player_id, line);
    const tier = at.tier >= 0 ? Number((cells[at.tier] ?? "").trim() || Number.NaN) : Number.NaN;
    if (Number.isFinite(tier)) {
      if (lastTier !== null && tier > lastTier && entries.length > 0) entries.push({ kind: "tier", key: `t-import-${line}` });
      lastTier = tier;
    }
    const mark = at.mark >= 0 ? (cells[at.mark] ?? "").trim().toLowerCase() : "";
    entries.push({ kind: "player", id: match.player_id, name: match.name, ...(isMark(mark) ? { mark } : {}) });
  });
  if (lineOf.size === 0) return { ok: false, error: "No players in the file match this season's board." };
  return { ok: true, entries, matched: lineOf.size, skipped, hasMarks: at.mark >= 0 };
}
