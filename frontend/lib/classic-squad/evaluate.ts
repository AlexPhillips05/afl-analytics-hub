// The figures shown for a squad, worked out round by round: who is on field from those who play, cover from the bench,
// the best 18 in bye rounds, captain and vice-captain. Players are treated as independent. Every bench player can
// cover, although only four emergencies are allowed: most absences are known before the round. Pure.
import {
  LINES, type Line, type Setting, type Slot, type Squad, type SquadInputs, type SquadPlayer,
} from "@/lib/classic-squad/types";
import { keepWeights, moneyValue, perRound } from "@/lib/classic-squad/value";

export type Man = { id: string; chance: number; score: number };
export type RoundFigures = { round: number; points: number; captain: string | null; vice: string | null };
export type Evaluation = {
  rounds: RoundFigures[];
  points: number;        // a round, weighted by the chance a starting player is still in the squad
  money: number;         // points a round its expected price changes should buy
  total: number;         // points + money
  cost: number;
  gain: number;          // expected change in squad value over the next six rounds
};

/** Each man's chance of being used: he plays and fewer than `places` of the better ones do. `men`: best first. */
export function usage(men: { chance: number }[], places: number): number[] {
  let count = [1];                                     // count[k]: chance that exactly k better men play
  return men.map(({ chance }) => {
    const free = count.slice(0, places).reduce((a, b) => a + b, 0);
    const next = new Array(count.length + 1).fill(0);
    count.forEach((c, k) => { next[k] += c * (1 - chance); next[k + 1] += c * chance; });
    count = next;
    return chance * free;
  });
}

export const byScore = (a: Man, b: Man) => b.score - a.score || (a.id < b.id ? -1 : 1);

/** Expected points of the best `best` scores among the lines' on-field players. Exact: the better men who play are
 * counted by line, as each line has only so many places. */
export function bestOf(lines: Record<Line, Man[]>, field: Record<Line, number>, best: number): number {
  const men = LINES.flatMap((line) => lines[line].map((m) => ({ ...m, line }))).sort(byScore);
  // better[line][k]: chance that k better men in the line play; the last entry is a full field or more.
  const better = Object.fromEntries(LINES.map((l) =>
    [l, [1, ...new Array(field[l]).fill(0)]])) as Record<Line, number[]>;
  let points = 0;
  for (const { line, chance, score } of men) {
    let others = [1];                                  // others[n]: chance n places elsewhere go to better men
    for (const l of LINES) {
      if (l === line) continue;
      const next = new Array(others.length + field[l]).fill(0);
      others.forEach((a, n) => better[l].forEach((b, k) => { next[n + k] += a * b; }));
      others = next;
    }
    const own = better[line];
    let free = 0;
    for (let k = 0; k < Math.min(field[line], best); k += 1) {
      free += own[k] * others.slice(0, best - k).reduce((a, b) => a + b, 0);
    }
    points += chance * free * score;
    better[line] = own.map((c, k) => (k < field[line] ? c * (1 - chance) : c) + (k > 0 ? own[k - 1] * chance : 0));
  }
  return points;
}

/** Expected points of a round's side before the captain. */
function side(lines: Record<Line, Man[]>, field: Record<Line, number>, best: number | null): number {
  if (best !== null) return bestOf(lines, field, best);
  return LINES.reduce((total, line) => {
    const men = [...lines[line]].sort(byScore);
    const u = usage(men, field[line]);
    return total + men.reduce((t, m, i) => t + u[i] * m.score, 0);
  }, 0);
}

/** The visitor's captain and vice-captain for a round, where they chose them. */
export type Chosen = { captain?: string; vice?: string };

/** The captain's extra points, the vice-captain's when he misses: the best pair, or the best with those the visitor
 * chose. One who can't play that round doesn't count. */
export function captains(men: Man[], chosen: Chosen = {}):
  { points: number; captain: string | null; vice: string | null } {
  const sorted = [...men].filter((m) => m.chance > 0).sort(byScore);
  const c1 = sorted.find((m) => m.id === chosen.captain);
  const v1 = sorted.find((m) => m.id === chosen.vice && m !== c1);
  let out = { points: 0, captain: null as string | null, vice: null as string | null };
  for (const c of c1 ? [c1] : sorted.length > 1 ? sorted.filter((m) => m !== v1) : sorted) {
    const v = v1 && v1 !== c ? v1 : sorted.filter((m) => m.id !== c.id)
      .reduce<Man | null>((b, m) => (b === null || m.chance * m.score > b.chance * b.score ? m : b), null);
    const points = c.chance * c.score + (v ? (1 - c.chance) * v.chance * v.score : 0);
    if (points > out.points + 1e-9) out = { points, captain: c.id, vice: v?.id ?? null };
  }
  return out;
}

export function evaluate(inputs: SquadInputs, squad: Squad, setting: Setting,
                         byId: Map<string, SquadPlayer> = new Map(inputs.players.map((p) => [p.id, p])),
                         chosen: Record<string, Chosen> = {}): Evaluation {
  const keep = keepWeights(inputs.rounds.length);
  // In id order, so the order of the slots can't change a last digit.
  const men = Object.entries(squad.slots).sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([id, slot]) => ({ p: byId.get(id)!, slot })).filter((m) => m.p);
  const rounds = inputs.rounds.map((round, i): RoundFigures => {
    const lines: Record<Line, Man[]> = { DEF: [], MID: [], RUC: [], FWD: [] };
    const utility: { man: Man; positions: Line[] }[] = [];
    const all: Man[] = [];
    for (const { p, slot } of men) {
      const g = p.games[i];
      if (!g || g.chance <= 0) continue;
      const man = { id: p.id, chance: g.chance, score: g.score };
      all.push(man);
      if (slot === "UTIL") utility.push({ man, positions: p.positions });
      else lines[slot].push(man);
    }
    const best = inputs.rules.byeRounds.includes(round) ? inputs.rules.byeBest : null;
    let points = side(lines, inputs.rules.field, best);
    // The utility covers one line a round, the one it helps most. With two positions he could cover whichever
    // turned out short, so his cover is a little understated.
    for (const { man, positions } of utility) {
      let to: Line | null = null;
      for (const line of positions) {
        const with_ = side({ ...lines, [line]: [...lines[line], man] }, inputs.rules.field, best);
        if (with_ > points) { points = with_; to = line; }
      }
      if (to) lines[to] = [...lines[to], man];
    }
    const c = captains(all, chosen[round]);
    return { round, points: points + c.points, captain: c.captain, vice: c.vice };
  });
  const scale = perRound(inputs);
  const points = rounds.reduce((t, r, i) => t + keep[i] * r.points, 0) / scale;
  const money = men.reduce((t, { p }) => t + moneyValue(p, keep, inputs.magic, setting), 0) / scale;
  return {
    rounds, points, money, total: points + money,
    cost: men.reduce((t, { p }) => t + p.price, 0), gain: men.reduce((t, { p }) => t + p.gain, 0),
  };
}

export const slotOf = (squad: Squad, id: string): Slot | undefined => squad.slots[id];
