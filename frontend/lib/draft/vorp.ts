// Value over replacement for a draft league: a line-for-line port of backend/app/fantasy.py `vorp` and
// `points_per_round`, plus pre-rostered players (taken or drafted) for draft mode. Pure. Kept identical to the Python
// by backend/tests/fixtures/vorp_cases.json (run by pytest and __tests__/draft-vorp.test.ts).

export const DRAFT_POSITIONS = ["DEF", "MID", "RUC", "FWD"] as const;
export type DraftPosition = (typeof DRAFT_POSITIONS)[number];

export type League = { leagueSize: number; starters: Record<DraftPosition, number> & { FLEX?: number }; bench: number };
export type VorpPlayer = { id: string; ppr: number; positions: string[] };
export type VorpValue = { vorp: number; position: DraftPosition | null };
export type VorpResult = { values: Map<string, VorpValue>; replacement: Record<DraftPosition, number> };

export const isDraftPosition = (p: string): p is DraftPosition => (DRAFT_POSITIONS as readonly string[]).includes(p);

const perPosition = (f: (p: DraftPosition) => number) =>
  Object.fromEntries(DRAFT_POSITIONS.map((p) => [p, f(p)])) as Record<DraftPosition, number>;

// Python orders strings by code point; player ids are ASCII, so plain < matches (localeCompare would not).
const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Expected points per remaining round (byes and missed games count as 0); after the last round, the season average. */
export function pointsPerRound(restAvg: number | null, games: number, remaining: number,
  seasonAvg: number | null): number {
  if (remaining <= 0) return seasonAvg ?? 0;
  if (restAvg === null) return 0;
  return (restAvg * games) / remaining;
}

/**
 * player id -> VORP and the position it's measured at. `prerostered` players (taken or drafted, in pick order) fill
 * slots first: each takes an open starter slot at the eligible position with the most open slots (the first listed on a
 * tie), else an open FLEX slot (any player with a position), else a bench spot, else nothing. Then, as the Python:
 * players are taken in descending PPR (ties by id); each fills an open starter slot at an eligible position (the one
 * with the fewest eligible players left below him; a tie goes to the position listed first), else an open FLEX slot if
 * he has a position, else a positionless bench spot while any remain. FLEX only changes how many are rostered:
 * replacement stays per real position. Replacement level per position = the best PPR among eligible players left
 * unrostered (0 if none). VORP = PPR - replacement at his best position. Pre-rostered players get no value here.
 */
export function vorp(players: VorpPlayer[], league: League, prerostered: VorpPlayer[] = []): VorpResult {
  const order = [...players].sort((a, b) => b.ppr - a.ppr || byId(a.id, b.id));
  const below = perPosition((p) => order.filter((x) => x.positions.includes(p)).length);
  const open = perPosition((p) => league.leagueSize * league.starters[p]);
  let flexLeft = league.leagueSize * (league.starters.FLEX ?? 0);
  let benchLeft = league.leagueSize * league.bench;

  for (const p of prerostered) {
    const eligible = p.positions.filter(isDraftPosition).filter((q) => open[q] > 0);
    if (eligible.length > 0) {
      open[eligible.reduce((best, q) => (open[q] > open[best] ? q : best))] -= 1;
    } else if (p.positions.length > 0 && flexLeft > 0) {
      flexLeft -= 1;
    } else if (benchLeft > 0) {
      benchLeft -= 1;
    }
  }

  const rostered = new Set<string>();
  for (const p of order) {
    for (const q of p.positions) if (isDraftPosition(q)) below[q] -= 1;
    const eligible = p.positions.filter(isDraftPosition).filter((q) => open[q] > 0);
    if (eligible.length > 0) {
      // min by (below, index in his positions): eligible keeps his order, so a strict < keeps the first on a tie.
      open[eligible.reduce((best, q) => (below[q] < below[best] ? q : best))] -= 1;
      rostered.add(p.id);
    } else if (p.positions.length > 0 && flexLeft > 0) {
      flexLeft -= 1;
      rostered.add(p.id);
    } else if (benchLeft > 0) {
      benchLeft -= 1;
      rostered.add(p.id);
    }
  }

  const replacement = perPosition((pos) =>
    order.reduce((m, x) => (!rostered.has(x.id) && x.positions.includes(pos) ? Math.max(m, x.ppr) : m), 0));
  const values = new Map<string, VorpValue>();
  for (const p of order) {
    const positions = p.positions.filter(isDraftPosition);
    if (positions.length === 0) {
      values.set(p.id, { vorp: 0, position: null });
      continue;
    }
    // max by (ppr - replacement, -index): a strict > keeps the first listed on a tie.
    const best = positions.reduce((b, q) => (p.ppr - replacement[q] > p.ppr - replacement[b] ? q : b));
    values.set(p.id, { vorp: p.ppr - replacement[best], position: best });
  }
  return { values, replacement };
}
