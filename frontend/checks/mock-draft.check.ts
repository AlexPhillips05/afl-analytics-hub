// Whole mock drafts between computer teams (the user's seat picks by the timed-out rule), against pass marks set in the
// spec before the settings in lib/mock/{opinions,choose}.ts were chosen. Needs the API running with the real board.
import { expect, test } from "vitest";

import { leagueFrom } from "@/lib/draft/pool";
import { latestBoard } from "@/lib/mock/board";
import { matched, shapeOf } from "@/lib/mock/choose";
import { autoPick, computerPick, engineFor, isUsersPick } from "@/lib/mock/engine";
import { teamPicks } from "@/lib/mock/order";
import { newDraft } from "@/lib/mock/start";
import { DEFAULT_SETUP, isFinished } from "@/lib/mock/types";

import { CASES } from "./mock-draft-cases";

const name = process.env.MOCK_CASE as keyof typeof CASES;
const { league, drafts } = CASES[name];
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

test(name, async () => {
  const board = (await latestBoard())!, teams = league.leagueSize;
  const shape = shapeOf(leagueFrom(league));
  const topGone = new Array<number>(10).fill(0), gaps: number[] = [], late: number[] = [], seen = new Set<string>();
  let spareRucks = 0, lopsided = 0;
  for (let seed = 1; seed <= drafts; seed++) {
    let d = newDraft({ season: board.season, rows: board.players, seed, now: new Date(0),
      setup: { ...DEFAULT_SETUP, league, position: (seed % teams) + 1 } });
    const engine = engineFor(d);
    while (!isFinished(d)) d = isUsersPick(d) ? autoPick(d, engine) : computerPick(d, engine);
    seen.add(d.picks.join());
    d.market.slice(0, 10).forEach((p, i) => { if (d.picks.slice(0, 2 * teams).includes(p.id)) topGone[i]++; });
    d.picks.slice(0, 60).forEach((id, i) => gaps.push(Math.abs(engine.rank.get(id)! - i - 1)));
    // How much later than the market the leading rucks go (undrafted: as if taken straight after the draft).
    d.market.slice(0, 60).forEach((p, i) => {
      if (p.positions.join() === "RUC") late.push((d.picks.includes(p.id) ? d.picks.indexOf(p.id) : d.picks.length) - i);
    });
    for (let t = 0; t < teams; t++) {
      const side = teamPicks(d.picks, t, teams).map((id) => engine.players.get(id)!.positions);
      if (side.filter((p) => p.join() === "RUC").length > league.ruc) spareRucks++;
      if (!shape.sides.some((s) => matched(side, s) === side.length)) lopsided++;
    }
  }
  const gone = Math.min(...topGone) / drafts, gap = median(gaps), rucks = spareRucks / (drafts * teams);
  process.stderr.write(`${name}: top 10 gone in two rounds ${(100 * gone).toFixed(1)}%, median gap ${gap}, `
    + `spare rucks ${(100 * rucks).toFixed(1)}%, lopsided sides ${lopsided}, different drafts ${seen.size}/${drafts}, top rucks go ${mean(late).toFixed(1)} places late\n`);
  expect(lopsided).toBe(0);
  expect(seen.size).toBe(drafts);
  if (name === "no ruck slot") expect(mean(late)).toBeLessThan(10);   // set before the FLEX rule was changed
  if (name !== "10x12") return;
  expect(gone).toBeGreaterThanOrEqual(0.95);
  expect(gap).toBeGreaterThanOrEqual(2);
  expect(gap).toBeLessThanOrEqual(8);
  expect(rucks).toBeLessThan(0.15);
});
