// The board as a CSV file: exactly the rows on screen, in their order, with the rank and tier the board shows. Built
// in the browser in draft mode and by app/fantasy/export/route.ts otherwise. Pure.
import type { FantasyPlayerRow } from "@/lib/api";
import { toCsv } from "@/lib/draft/csv";
import type { BoardGroup } from "@/lib/fantasy";
import { team } from "@/lib/teams";

export type ExportLine = {
  rank: number | null; tier: number | null; row: FantasyPlayerRow; status?: "available" | "taken" | "drafted";
};

const one = (n: number | null) => (n === null ? "" : (Math.round(n * 10) / 10).toFixed(1));

/** Lines in board order; a group labelled "Tier N" gives tier N, any other group (untiered, "No ...") none. */
export function boardLines(groups: BoardGroup[], rankOf: Map<string, number>): ExportLine[] {
  return groups.flatMap((g) => {
    const m = /^Tier (\d+)$/.exec(g.label);
    const tier = m ? Number(m[1]) : null;
    return g.rows.map((row) => ({ rank: rankOf.get(row.player_id) ?? null, tier, row }));
  });
}

export function exportCsv(lines: ExportLine[]): string {
  const withStatus = lines.some((l) => l.status !== undefined);
  const head = ["rank", "player", "team", "positions", "avg", "last_avg", "chance_100", "games", "total", "vorp", "tier"];
  return toCsv([
    withStatus ? [...head, "status"] : head,
    ...lines.map(({ rank, tier, row, status }) => {
      const cells = [
        rank ?? "", row.name, team(row.team).name, row.positions.join("/"), one(row.expected_season_avg),
        one(row.last_season_avg ?? null), row.p_avg_100 == null ? "" : Math.round(row.p_avg_100 * 100),
        one(row.expected_games_remaining), one(row.expected_season_total), one(row.vorp), tier ?? "",
      ];
      return withStatus ? [...cells, status ?? "available"] : cells;
    }),
  ]);
}

export function exportFileName({ season, round, yours }: { season: number; round: number; yours: boolean }): string {
  const when = round === -1 ? "preseason" : `after-r${round}`;
  return `behind-the-posts-fantasy-${season}-${when}${yours ? "-yours" : ""}.csv`;
}
