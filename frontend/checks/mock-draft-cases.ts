// League shapes the simulation check plays, and how many drafts of each.
const league = (leagueSize: number, flex: number, bench: number) =>
  ({ leagueSize, def: 2, mid: 3, ruc: 1, fwd: 2, flex, bench, basis: "round" as const });
/** No RUC slot, one FLEX: rucks can only start at FLEX. */
const noRuck = { ...league(16, 1, 4), ruc: 0 };

export const CASES = {
  "6x12": { league: league(6, 0, 4), drafts: 1000 },
  "10x12": { league: league(10, 0, 4), drafts: 1000 },
  "18x12": { league: league(18, 0, 4), drafts: 1000 },
  "flex 2": { league: league(10, 2, 4), drafts: 200 },
  "no ruck slot": { league: noRuck, drafts: 200 },
  "int 0": { league: league(10, 0, 0), drafts: 200 },
  "int 1": { league: league(10, 0, 1), drafts: 200 },
  "int 2": { league: league(10, 0, 2), drafts: 200 },
  "int 8": { league: league(10, 0, 8), drafts: 200 },
};
