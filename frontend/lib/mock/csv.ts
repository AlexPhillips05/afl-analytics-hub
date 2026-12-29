// A mock draft as a CSV file, one line per pick. Pure.
import { toCsv } from "@/lib/draft/csv";
import { roundOf, teamAt } from "@/lib/mock/order";
import type { MockDraft } from "@/lib/mock/types";
import { team } from "@/lib/teams";

export const teamName = (index: number, draft: Pick<MockDraft, "userTeam">) =>
  (index === draft.userTeam ? "You" : `Team ${index + 1}`);

export function mockCsv(draft: MockDraft, averages: Map<string, number | null>): string {
  const teams = draft.league.leagueSize;
  const index = new Map(draft.market.map((p, i) => [p.id, i]));
  return toCsv([
    ["pick", "round", "team", "player", "club", "positions", "market_rank", "avg"],
    ...draft.picks.map((id, i) => {
      const at = index.get(id)!, p = draft.market[at];
      return [i + 1, roundOf(i, teams) + 1, teamName(teamAt(i, teams), draft), p.name, team(p.team).name,
        p.positions.join("/"), at + 1, averages.get(id)?.toFixed(1) ?? ""];
    }),
  ]);
}

export const mockFileName = (season: number) => `behind-the-posts-mock-draft-${season}.csv`;
