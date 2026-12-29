// Starting a mock draft: the order the computer teams work from, and a new draft from setup's choices. Pure.
import type { FantasyPlayerRow } from "@/lib/api";
import { ADP_PLATFORMS } from "@/lib/adp";
import { random } from "@/lib/mock/opinions";
import type { MockDraft, MockOrder, MockPlayer, MockSetup } from "@/lib/mock/types";

/** What setup needs of a board row (the setup page sends only this to the browser). */
export type StartRow = Pick<FantasyPlayerRow, "player_id" | "name" | "team" | "positions" | "rank" | "market_rank" | "adp">;

/** Market order, plus each ADP platform with a figure for someone on the board. */
export function orderOptions(rows: StartRow[]): { id: MockOrder; label: string }[] {
  return [{ id: "market", label: "Market order" },
    ...ADP_PLATFORMS.filter((p) => rows.some((r) => typeof r.adp?.[p.id] === "number"))
      .map((p) => ({ id: p.id, label: `${p.label} ADP` }))];
}

const marketRank = (r: StartRow) => r.market_rank ?? r.rank;

/** The board, first pick first: market order, or a platform's ADP with players it leaves out after, in market order. */
export function startOrder(rows: StartRow[], order: MockOrder): MockPlayer[] {
  const adp = (r: StartRow) => (order === "market" ? null : r.adp?.[order]) ?? Infinity;
  return [...rows].sort((a, b) => {
    const x = adp(a), y = adp(b);
    return x === y ? marketRank(a) - marketRank(b) : x - y;
  }).map((r) => ({ id: r.player_id, name: r.name, team: r.team, positions: r.positions }));
}

export function newDraft({ season, rows, setup, seed, now }: {
  season: number; rows: StartRow[]; setup: MockSetup; seed: number; now: Date;
}): MockDraft {
  const { leagueSize } = setup.league;
  // An order remembered from a platform that has no figures here falls back to the market.
  const order = orderOptions(rows).some((o) => o.id === setup.order) ? setup.order : "market";
  return {
    version: 1, id: `${now.getTime()}-${seed}`, season, seed, startedAt: now.toISOString(), league: { ...setup.league },
    userTeam: setup.position === "random" ? Math.floor(random(seed ^ 0x5bd1e995)() * leagueSize)
      : Math.min(setup.position, leagueSize) - 1,
    order, timer: setup.timer, market: startOrder(rows, order), picks: [], queue: [],
  };
}
