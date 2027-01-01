// The list as a CSV, in list order whatever the page's filters. Pure.
import { ADP_PLATFORMS } from "@/lib/adp";
import { toCsv } from "@/lib/draft/csv";
import { type ListLine, posRankLabel } from "@/lib/list/ranks";
import { team } from "@/lib/teams";

const one = (v: number | null | undefined) => (v === null || v === undefined ? "" : Math.round(v * 10) / 10);

export function listCsv(lines: ListLine[]): string {
  const head = ["rank", "player", "team", "positions", "pos_rank", "tier", "avg", "games", "total", "vorp", "last_avg",
    ...ADP_PLATFORMS.map((p) => `adp_${p.id}`), "mark"];
  const body = lines.flatMap((l) => {
    if (l.kind === "tier") return [];
    const r = l.row;
    if (r === null) return [["", l.entry.name, "", "", "", l.tier, "", "", "", "", "", ...ADP_PLATFORMS.map(() => ""), l.entry.mark ?? ""]];
    return [[l.rank ?? "", r.name, team(r.team).name, r.positions.join("/"),
      l.posRanks.map(posRankLabel).join("/"), l.tier, one(r.expected_season_avg),
      one(r.expected_games_remaining), Math.round(r.expected_season_total), one(r.vorp), one(r.last_season_avg),
      ...ADP_PLATFORMS.map((p) => one(r.adp?.[p.id])), l.entry.mark ?? ""]];
  });
  return toCsv([head, ...body]);
}

export const listFileName = (season: number) => `behind-the-posts-pre-draft-list-${season}.csv`;
