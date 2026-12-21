// Your rankings from a CSV: header aliases, names matched after normalising (accents, punctuation, case), a team column
// to separate same-name players, "did you mean" suggestions for the rest, and bad rows listed rather than fatal. Pure.
import { parseCsv } from "@/lib/draft/csv";
import type { YourRanking, YourRankings } from "@/lib/draft/types";
import { TEAMS } from "@/lib/teams";

export type ImportCandidate = { player_id: string; name: string; team: string };
export type NeedsLook = {
  line: number; player: string; team: string | null; avg: number; games?: number;
  kind: "ambiguous" | "unmatched"; options: ImportCandidate[];
};
export type Skipped = { line: number; text: string; reason: string };
export type ImportReport = {
  fileName: string; rows: Record<string, YourRanking>; matched: number; needsLook: NeedsLook[]; skipped: Skipped[];
};

const HEADERS = {
  player: ["player", "name", "player name"],
  avg: ["avg", "average", "projected average", "proj avg", "projection"],
  team: ["team", "club"],
  games: ["games", "gms", "games remaining"],
};

export function normaliseName(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

// Names fans use for each club, beyond the display name, short name and code in TEAMS.
const TEAM_EXTRAS: Record<string, string[]> = {
  Adelaide: ["crows", "ad"], "Brisbane Lions": ["brisbane", "lions", "bl"], Carlton: ["blues", "ca"],
  Collingwood: ["magpies", "pies", "cw"], Essendon: ["bombers", "es"], Fremantle: ["dockers", "freo", "fr"],
  Geelong: ["cats", "ge"], "Gold Coast": ["suns", "gc"], GWS: ["giants", "greater western sydney", "gw"],
  Hawthorn: ["hawks", "ha"], Melbourne: ["demons", "dees", "me"], "North Melbourne": ["kangaroos", "roos", "nm"],
  "Port Adelaide": ["power", "pa"], Richmond: ["tigers", "ri"], "St Kilda": ["saints", "sk"], Sydney: ["swans", "sy"],
  "West Coast": ["eagles", "wc"], Footscray: ["bulldogs", "dogs", "western bulldogs", "wb"],
};

const TEAM_ALIASES = new Map<string, string>(Object.entries(TEAMS).flatMap(([key, t]) =>
  [key, t.name, t.short, t.code, ...(TEAM_EXTRAS[key] ?? [])].map((alias) => [normaliseName(alias), key] as const)));

export const teamKey = (text: string): string | null => TEAM_ALIASES.get(normaliseName(text)) ?? null;

function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

const surname = (n: string) => n.split(" ").slice(-1)[0] ?? "";

/** Up to three closest names: same surname first, then spelling distance (within a quarter of the name, at least 2);
 * same club first when the row names one. */
function suggest(name: string, team: string | null, players: ImportCandidate[]): ImportCandidate[] {
  const target = normaliseName(name);
  return players
    .map((p) => {
      const n = normaliseName(p.name);
      return { p, same: surname(n) === surname(target), d: levenshtein(n, target), club: team !== null && p.team === team };
    })
    .filter((x) => x.same || x.d <= Math.max(2, Math.floor(target.length / 4)))
    .sort((a, b) => Number(b.club) - Number(a.club) || Number(b.same) - Number(a.same) || a.d - b.d
      || a.p.name.localeCompare(b.p.name))
    .slice(0, 3)
    .map((x) => x.p);
}

const number = (text: string) => (text.trim() === "" ? undefined : Number(text.trim()));

export function importRankings(text: string, fileName: string, players: ImportCandidate[], remainingRounds: number):
  { ok: true; report: ImportReport } | { ok: false; error: string } {
  const table = parseCsv(text);
  if (table.length === 0) return { ok: false, error: "The file is empty." };
  const head = table[0].map(normaliseName);
  const col = (names: string[]) => head.findIndex((h) => names.includes(h));
  const at = { player: col(HEADERS.player), avg: col(HEADERS.avg), team: col(HEADERS.team), games: col(HEADERS.games) };
  if (at.player < 0) return { ok: false, error: "The file needs a player (or name) column." };
  if (at.avg < 0) return { ok: false, error: "The file needs an avg (or average) column." };

  const byName = new Map<string, ImportCandidate[]>();
  for (const p of players) byName.set(normaliseName(p.name), [...(byName.get(normaliseName(p.name)) ?? []), p]);

  const rows: Record<string, YourRanking> = {};
  const lineOf = new Map<string, { line: number; text: string; name: string }>();
  const needsLook: NeedsLook[] = [];
  const skipped: Skipped[] = [];

  table.slice(1).forEach((cells, k) => {
    const line = k + 2;
    const raw = cells.join(",");
    const name = (cells[at.player] ?? "").trim();
    const avg = number(cells[at.avg] ?? "");
    const games = at.games >= 0 ? number(cells[at.games] ?? "") : undefined;
    const teamText = at.team >= 0 ? (cells[at.team] ?? "").trim() : "";
    const team = teamText ? teamKey(teamText) : null;
    const skip = (reason: string) => skipped.push({ line, text: raw, reason });
    if (!name) return skip("no player name");
    if (avg === undefined || !Number.isFinite(avg)) return skip("avg isn't a number");
    if (avg < 0) return skip("avg is negative");
    if (games !== undefined && (!Number.isFinite(games) || games < 0)) return skip("games isn't a number");
    if (games !== undefined && games > remainingRounds) return skip(`games is more than the ${remainingRounds} rounds left`);

    const value: YourRanking = games === undefined ? { avg } : { avg, games };
    const same = byName.get(normaliseName(name)) ?? [];
    const matches = same.length > 1 && team !== null ? same.filter((p) => p.team === team) : same;
    if (matches.length === 1) {
      const id = matches[0].player_id;
      const earlier = lineOf.get(id);
      if (earlier) skipped.push({ line: earlier.line, text: earlier.text, reason: `${earlier.name} appears again on row ${line}` });
      rows[id] = value;
      lineOf.set(id, { line, text: raw, name });
      return;
    }
    const look = { line, player: name, team, avg, ...(games === undefined ? {} : { games }) };
    needsLook.push(matches.length > 1
      ? { ...look, kind: "ambiguous", options: matches }
      : { ...look, kind: "unmatched", options: suggest(name, team, players) });
  });
  skipped.sort((a, b) => a.line - b.line);
  return { ok: true, report: { fileName, rows, matched: Object.keys(rows).length, needsLook, skipped } };
}

export function resolveImport(report: ImportReport, choices: Record<number, string | null>, now = new Date()): YourRankings {
  const rows = { ...report.rows };
  for (const look of report.needsLook) {
    const id = choices[look.line];
    if (id) rows[id] = look.games === undefined ? { avg: look.avg } : { avg: look.avg, games: look.games };
  }
  return { fileName: report.fileName, importedAt: now.toISOString(), rows };
}
