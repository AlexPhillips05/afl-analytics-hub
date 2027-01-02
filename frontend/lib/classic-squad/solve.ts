// The best squad under the cap as a mixed integer problem for HiGHS, in its LP text format. It gives each player one
// role for the whole period; evaluate.ts has the figures shown. Pure apart from the HiGHS instance passed in.
import { evaluate, usage } from "@/lib/classic-squad/evaluate";
import {
  LINES, type Line, type Rules, type Setting, type Slot, type Squad, type SquadInputs,
} from "@/lib/classic-squad/types";
import { keepWeights, moneyValue, pointsValue } from "@/lib/classic-squad/value";

/** What is used of the `highs` package. */
export type Highs = {
  solve: (lp: string, options?: Record<string, unknown>) =>
    { Status: string; ObjectiveValue: number; Columns: Record<string, { Primal?: number }> };
};
export type Limits = {
  locked?: string[];
  out?: string[];
  /** Change at most this many players of `from` (which may have empty places: filling one isn't a change). */
  near?: { from: string[]; changes: number };
  cap?: number;                     // instead of the rules': a traded squad's value plus the bank
  /** Solve once, with the cover this squad needs: for small questions about a squad already solved. */
  like?: Squad;
  budget?: number;                  // seconds for all of a question's passes, instead of BUDGET
  /** Throw SolverTimeout rather than give a squad the time cut short: for an answer that will be kept. */
  whole?: boolean;
  /** Called when the time cut an answer short, so there may be a better one. */
  onCut?: () => void;
};
/** A regular's typical chance of playing, for what bench cover is worth inside the solver. */
const TYPICAL = 0.88;
const PASSES = 4;
/** Seconds for all of a question's passes. Only an answer cut off by the limit can differ between machines. */
const BUDGET = 20;
/** The same when the visitor tries again after it ran out. */
export const LONGER = 60;
/** Seconds left of a budget that starts now. */
export function clock(budget: number = BUDGET): () => number {
  const start = performance.now();
  return () => budget - (performance.now() - start) / 1000;
}
const OPTIONS = { mip_rel_gap: 0, mip_abs_gap: 1e-4 };

/** HiGHS stopped, usually at the time limit, before it found a squad or showed there is none. */
export class SolverTimeout extends Error {
  constructor(status: string) {
    super(`The solver stopped without an answer: ${status}`);
    this.name = "SolverTimeout";
  }
}

/** The share of a bench player's points each line uses, first and second in, and the utility's. */
export type Cover = { bench: Record<Line, number[]>; utility: number };

/** The chance each of `bench` extra players is needed when the on-field ones play with these chances. */
export function needed(field: number[], bench: number): number[] {
  const u = usage([...field, ...new Array(bench).fill(1)].map((chance) => ({ chance })), field.length);
  return u.slice(field.length);
}

const typicalCover = (rules: Rules): Cover => ({
  bench: Object.fromEntries(LINES.map((l) =>
    [l, needed(new Array(rules.field[l]).fill(TYPICAL), rules.squad[l] - rules.field[l])])) as Record<Line, number[]>,
  utility: 0.1,
});

/** The cover a squad needs, from its own on-field players' chances: rookies on field miss far more games. An empty
 * place counts as a typical regular. */
export function coverFor(inputs: SquadInputs, field: Record<Line, string[]>): Cover {
  const keep = keepWeights(inputs.rounds.length);
  const byId = new Map(inputs.players.map((p) => [p.id, p]));
  const chance = (id: string) => {
    const games = byId.get(id)!.games.map((g, i) => (g ? [keep[i], keep[i] * g.chance] : [0, 0]));
    return games.reduce((t, g) => t + g[1], 0) / Math.max(games.reduce((t, g) => t + g[0], 0), 1e-9);
  };
  const bench = Object.fromEntries(LINES.map((l) => [l,
    needed(Array.from({ length: inputs.rules.field[l] }, (_, i) => (field[l][i] ? chance(field[l][i]) : TYPICAL)),
      inputs.rules.squad[l] - inputs.rules.field[l] + 1)])) as Record<Line, number[]>;
  const utility = Math.max(...LINES.map((l) => bench[l].pop()!));       // one more than the bench holds
  return { bench, utility };
}

/** A squad's on-field players by line: the best of each line by expected points. */
export function fieldOf(inputs: SquadInputs, squad: Squad): Record<Line, string[]> {
  const keep = keepWeights(inputs.rounds.length);
  const mine = inputs.players.filter((p) => p.id in squad.slots)
    .map((p) => ({ id: p.id, points: pointsValue(p, keep) }))
    .sort((a, b) => b.points - a.points || (a.id < b.id ? -1 : 1));
  return Object.fromEntries(LINES.map((l) =>
    [l, mine.filter((m) => squad.slots[m.id] === l).slice(0, inputs.rules.field[l]).map((m) => m.id)],
  )) as Record<Line, string[]>;
}

type Column = { name: string; id: string; slot: Slot | "CAPTAIN"; field: boolean; objective: number };

function columns(inputs: SquadInputs, setting: Setting, out: Set<string>, cover: Cover): Column[] {
  const keep = keepWeights(inputs.rounds.length);
  const sorted = [...inputs.players].sort((a, b) => (a.id < b.id ? -1 : 1));   // the same input, the same squad
  return sorted.flatMap((p, i): Column[] => {
    if (out.has(p.id)) return [];
    const points = pointsValue(p, keep);
    const money = moneyValue(p, keep, inputs.magic, setting);
    const own = LINES.filter((l) => p.positions.includes(l)).flatMap((l): Column[] => {
      const bench = inputs.rules.squad[l] - inputs.rules.field[l];
      return [
        { name: `f${l}${i}`, id: p.id, slot: l, field: true, objective: points + money },
        ...Array.from({ length: bench }, (_, k) => ({
          name: `b${k + 1}${l}${i}`, id: p.id, slot: l, field: false,
          objective: points * cover.bench[l][k] + money,
        })),
      ];
    });
    return [...own, { name: `u${i}`, id: p.id, slot: "UTIL", field: false, objective: points * cover.utility + money },
      { name: `c${i}`, id: p.id, slot: "CAPTAIN", field: false, objective: points }];
  });
}

const terms = (cs: Column[], by: (c: Column) => number = () => 1) =>
  cs.map((c) => { const v = by(c); return `${v < 0 ? "-" : "+"} ${Math.abs(v)} ${c.name}`; }).join(" ");

/** The LP text, and its columns; `cheapest`: the least a legal squad can cost, ignoring the cap. */
function build(inputs: SquadInputs, setting: Setting, limits: Limits, cover: Cover,
               cheapest = false): { lp: string; cols: Column[] } {
  const price = new Map(inputs.players.map((p) => [p.id, p.price / 1000]));
  const cols = columns(inputs, setting, new Set(limits.out ?? []), cover);
  const places = cols.filter((c) => c.slot !== "CAPTAIN");
  const mine = new Map<string, Column[]>();
  for (const c of cols) mine.set(c.id, [...(mine.get(c.id) ?? []), c]);
  const rows: string[] = [];
  const locked = new Set(limits.locked ?? []);
  let n = 0;
  for (const [id, cs] of mine) {
    const own = cs.filter((c) => c.slot !== "CAPTAIN");
    rows.push(` p${n}: ${terms(own)} ${locked.has(id) ? "=" : "<="} 1`);
    const captain = cs.find((c) => c.slot === "CAPTAIN")!.name;
    rows.push(` q${n}: ${captain} ${terms(own.filter((c) => c.field), () => -1)} <= 0`);
    n += 1;
  }
  for (const l of LINES) {
    rows.push(` field${l}: ${terms(places.filter((c) => c.slot === l && c.field))} = ${inputs.rules.field[l]}`);
    for (let k = 1; k <= inputs.rules.squad[l] - inputs.rules.field[l]; k += 1) {
      rows.push(` bench${k}${l}: ${terms(places.filter((c) => c.name.startsWith(`b${k}${l}`)))} = 1`);
    }
  }
  rows.push(` utility: ${terms(places.filter((c) => c.slot === "UTIL"))} = 1`);
  rows.push(` captain: ${terms(cols.filter((c) => c.slot === "CAPTAIN"))} = 1`);
  const cost = terms(places, (c) => price.get(c.id)!);
  if (!cheapest) rows.push(` cap: ${cost} <= ${(limits.cap ?? inputs.rules.cap) / 1000}`);
  if (limits.near) {
    const from = new Set(limits.near.from);
    const kept = places.filter((c) => from.has(c.id));
    if (kept.length) rows.push(` near: ${terms(kept)} >= ${from.size - limits.near.changes}`);
  }
  const objective = cheapest ? cost : terms(cols, (c) => Number(c.objective.toFixed(4)));
  return {
    lp: [cheapest ? "Minimize" : "Maximize", ` value: ${objective}`, "Subject To", ...rows, "Binary",
      ...cols.map((c) => ` ${c.name}`), "End"].join("\n"),
    cols,
  };
}

/** Too few of `near`'s players can still be picked to keep as many as it asks. */
function tooFewLeft(inputs: SquadInputs, limits: Limits): boolean {
  if (!limits.near) return false;
  const from = new Set(limits.near.from);
  const out = new Set(limits.out ?? []);
  const left = inputs.players.filter((p) => from.has(p.id) && !out.has(p.id)).length;
  return left < from.size - limits.near.changes;
}

/** Locks that can't be picked: ruled out, or not in the player list. */
function unpickable(inputs: SquadInputs, limits: Limits): string[] {
  const known = new Set(inputs.players.map((p) => p.id));
  const out = new Set(limits.out ?? []);
  return [...new Set(limits.locked ?? [])].filter((id) => !known.has(id) || out.has(id));
}

/** The best squad, or null if none fits. Throws SolverTimeout if time runs out before any is found.
 * Solved a few times, each with the cover the last squad turned out to need; the one with the best figures is kept. */
export function solve(highs: Highs, inputs: SquadInputs, setting: Setting, limits: Limits = {}): Squad | null {
  if (unpickable(inputs, limits).length > 0 || tooFewLeft(inputs, limits)) return null;
  const time = clock(limits.budget);
  let best: { squad: Squad; total: number } | null = null;
  let cover = limits.like ? coverFor(inputs, fieldOf(inputs, limits.like)) : typicalCover(inputs.rules);
  const seen = new Set<string>();
  for (let pass = 0; pass < (limits.like ? 1 : PASSES); pass += 1) {
    const left = time();
    if (best && left < 1) {
      if (limits.whole) throw new SolverTimeout("no time for another pass");
      limits.onCut?.();
      break;
    }
    const { lp, cols } = build(inputs, setting, limits, cover);
    const result = highs.solve(lp, { ...OPTIONS, time_limit: left });
    const on = cols.filter((c) => c.slot !== "CAPTAIN" && (result.Columns[c.name]?.Primal ?? 0) > 0.5);
    if (result.Status === "Infeasible") break;
    if (limits.whole && result.Status !== "Optimal") throw new SolverTimeout(result.Status);
    if (result.Status !== "Optimal") limits.onCut?.();
    if (on.length === 0) {                                     // no squad before it stopped
      if (best) break;
      throw new SolverTimeout(result.Status);
    }
    const squad: Squad = { slots: Object.fromEntries(on.map((c) => [c.id, c.slot as Slot])) };
    const total = evaluate(inputs, squad, setting).total;
    if (!best || total > best.total) best = { squad, total };
    const key = on.map((c) => c.name).join();
    if (seen.has(key)) break;
    seen.add(key);
    cover = coverFor(inputs, fieldOf(inputs, squad));
  }
  return best?.squad ?? null;
}

export type Impossible =
  | { kind: "player"; ids: string[] }                          // locked, but ruled out or not in the list
  | { kind: "line"; line: Line; locked: number; places: number }
  | { kind: "few"; line: Line; left: number; places: number }   // the rest are ruled out
  | { kind: "positions" }
  | { kind: "cap"; short: number };

/** Why no squad fits the locks. `positions` too when money isn't the reason. */
export function whyNot(highs: Highs, inputs: SquadInputs, limits: Limits): Impossible {
  const ids = unpickable(inputs, limits);
  if (ids.length > 0) return { kind: "player", ids };
  const out = new Set(limits.out ?? []);
  for (const line of LINES) {
    const left = inputs.players.filter((p) => !out.has(p.id) && p.positions.includes(line)).length;
    const places = inputs.rules.squad[line];
    if (left < places) return { kind: "few", line, left, places };
  }
  const locked = new Set(limits.locked ?? []);
  const mine = inputs.players.filter((p) => locked.has(p.id));
  for (const line of LINES) {
    const only = mine.filter((p) => p.positions.length === 1 && p.positions[0] === line).length;
    const places = inputs.rules.squad[line];
    if (only > places + 1) return { kind: "line", line, locked: only, places };      // one more fits at the utility
  }
  if (tooFewLeft(inputs, limits)) return { kind: "positions" };
  const { lp } = build(inputs, { money: 0, elite: 0 }, limits, typicalCover(inputs.rules), true);
  const result = highs.solve(lp, { ...OPTIONS, time_limit: limits.budget ?? BUDGET });
  if (result.Status === "Infeasible") return { kind: "positions" };
  if (result.Status !== "Optimal") throw new SolverTimeout(result.Status);
  const short = Math.round(result.ObjectiveValue * 1000 - (limits.cap ?? inputs.rules.cap));
  return short > 0 ? { kind: "cap", short } : { kind: "positions" };
}
