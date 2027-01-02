// Every player's best swap, quickly, and the solver's squad with the swaps that still help made. Pure.
// The same answers as `alternatives(...)[0]` a player at a time, without working out unchanged lines again.
import { bestOf, byScore, evaluate, type Man } from "@/lib/classic-squad/evaluate";
import type { Limits } from "@/lib/classic-squad/solve";
import { roomFor, TRIED } from "@/lib/classic-squad/swaps";
import {
  LINES, type Line, type Setting, type Slot, type Squad, type SquadInputs, type SquadPlayer,
} from "@/lib/classic-squad/types";
import { keepWeights, moneyValue, pointsValue } from "@/lib/classic-squad/value";

/** Change in points a round (`total` counts money too); minus: worse. `money`: dollars left over. */
export type Best = { id: string; total: number; points: number; money: number };
type Found = Best & { squad: Squad };

/** A swap adding no more than this isn't made when tidying. */
export const ADDS = 0.05;
const SAME = 1e-6;                 // closer than this, `evaluate` decides

type Lines = Record<Line, Man[]>;
/** A round with one place empty, before anyone comes in. */
type Round = {
  lines: Lines;                    // best first
  value: Record<Line, number>;     // each line's points
  sum: number;
  utility: { man: Man; positions: Line[]; adds: Partial<Record<Line, number>> } | null;
  bye: boolean;
  exact: number;                   // as it stands, counting only the best in a bye round
};
/** One way of making room: the empty place, who is left where, and their rounds. */
type Hole = { to: Slot; slots: Squad["slots"]; rounds: Round[] };

const insert = (men: Man[], man: Man): Man[] => {
  const at = men.findIndex((m) => byScore(man, m) < 0);
  return at < 0 ? [...men, man] : [...men.slice(0, at), man, ...men.slice(at)];
};

/** Expected points of a line, best first: evaluate.ts `usage`, added up. */
function lineValue(men: Man[], places: number): number {
  const count = new Array(places).fill(0);             // count[k]: chance that exactly k better men play
  count[0] = 1;
  let free = 1;
  let points = 0;
  for (const { chance, score } of men) {
    points += chance * free * score;
    free -= chance * count[places - 1];
    for (let k = places - 1; k > 0; k -= 1) count[k] = count[k] * (1 - chance) + count[k - 1] * chance;
    count[0] *= 1 - chance;
  }
  return points;
}

/** The captain's extra points (evaluate.ts `captains`) with one more man. */
function captainWith(men: Man[], extra: Man | null): number {
  let first = 0;                                       // the two best expected scores: who would be vice-captain
  let second = 0;
  for (const m of men) {
    const e = m.chance * m.score;
    if (e > first) { second = first; first = e; } else if (e > second) second = e;
  }
  const x = extra ? extra.chance * extra.score : 0;
  let best = extra ? x + (1 - extra.chance) * first : 0;
  for (const m of men) {
    const e = m.chance * m.score;
    best = Math.max(best, e + (1 - m.chance) * Math.max(e === first ? second : first, x));
  }
  return best;
}

const fits = (p: SquadPlayer, slot: Slot) => slot === "UTIL" || p.positions.includes(slot as Line);

/** Works out swaps for one set of inputs; `all` is every player's best, null where there is none. */
function swapper(inputs: SquadInputs, setting: Setting, out: string[], cap: number) {
  const { field, byeRounds, byeBest } = inputs.rules;
  const keep = keepWeights(inputs.rounds.length);
  const byId = new Map(inputs.players.map((p) => [p.id, p]));
  const men = new Map(inputs.players.map((p) => [p.id, p.games.map((g): Man | null =>
    (g && g.chance > 0 ? { id: p.id, chance: g.chance, score: g.score } : null))]));
  const money = new Map(inputs.players.map((p) => [p.id, moneyValue(p, keep, inputs.magic, setting)]));
  const worth = new Map(inputs.players.map((p) => [p.id, pointsValue(p, keep) + money.get(p.id)!]));
  const ruledOut = new Set(out);
  const ranked = inputs.players.filter((p) => !ruledOut.has(p.id))
    .sort((a, b) => worth.get(b.id)! - worth.get(a.id)! || (a.id < b.id ? -1 : 1));

  /** A bye round's points, with the utility in the line he helps most, as `evaluate` has it. */
  const byePoints = (lines: Lines, utility: { man: Man; positions: Line[] } | null): number =>
    (utility?.positions ?? []).reduce((best, line) =>
      Math.max(best, bestOf({ ...lines, [line]: [...lines[line], utility!.man] }, field, byeBest)),
    bestOf(lines, field, byeBest));

  function hole(to: Slot, slots: Squad["slots"]): Hole {
    const rounds = inputs.rounds.map((round, i): Round => {
      const lines: Lines = { DEF: [], MID: [], RUC: [], FWD: [] };
      let utility: Round["utility"] = null;
      for (const [id, slot] of Object.entries(slots)) {
        const man = men.get(id)?.[i];
        if (!man) continue;
        if (slot === "UTIL") utility = { man, positions: byId.get(id)!.positions, adds: {} };
        else lines[slot].push(man);
      }
      for (const l of LINES) lines[l].sort(byScore);
      const value = Object.fromEntries(LINES.map((l) => [l, lineValue(lines[l], field[l])])) as Round["value"];
      const sum = LINES.reduce((t, l) => t + value[l], 0);
      let most = 0;
      if (utility) {
        for (const l of utility.positions) {
          const adds = lineValue(insert(lines[l], utility.man), field[l]) - value[l];
          utility.adds[l] = adds;
          most = Math.max(most, adds);
        }
      }
      const bye = byeRounds.includes(round);
      return { lines, value, sum, utility, bye, exact: bye ? byePoints(lines, utility) : sum + most };
    });
    return { to, slots, rounds };
  }

  /** A round's points with `man` in the empty place, counting every score even in a bye round. */
  function points(r: Round, to: Slot, man: Man, positions: Line[]): number {
    const gain = (l: Line, line: Man[]) => lineValue(line, field[l]) - r.value[l];
    if (to === "UTIL") return r.sum + Math.max(0, ...positions.map((l) => gain(l, insert(r.lines[l], man))));
    const line = insert(r.lines[to], man);
    const own = gain(to, line);
    let most = own;
    for (const l of r.utility?.positions ?? []) {
      most = Math.max(most, l === to ? gain(to, insert(line, r.utility!.man)) : own + r.utility!.adds[l]!);
    }
    return r.sum + most;
  }

  /** A bye round's points with `man` in the empty place. */
  const byeWith = (r: Round, to: Slot, man: Man, positions: Line[]): number =>
    (to === "UTIL" ? byePoints(r.lines, { man, positions })
      : byePoints({ ...r.lines, [to]: [...r.lines[to], man] }, r.utility));

  function best(squad: Squad, gone: string, now: ReturnType<typeof evaluate>): Found | null {
    const leaving = byId.get(gone);
    if (!leaving) return null;
    const room = roomFor(cap, now.cost, leaving.price);
    const free = squad.slots[gone];
    const rest = Object.fromEntries(Object.entries(squad.slots).filter(([id]) => id !== gone)) as Squad["slots"];
    const holes = [hole(free, rest)];
    for (const [id, slot] of Object.entries(rest)) {   // or a team-mate moves line to make room
      const mate = byId.get(id);
      if (slot !== free && mate && fits(mate, free)) holes.push(hole(slot, { ...rest, [id]: free }));
    }
    const left = inputs.rounds.map((_, i) => Object.keys(rest).flatMap((id) => men.get(id)?.[i] ?? []));
    const candidates = ranked
      .filter((p) => !(p.id in squad.slots) && p.price <= room && holes.some((h) => fits(p, h.to)))
      .slice(0, TRIED);
    // The most each could bring, exact but for bye rounds; those are slow, so worked out best first and only while it
    // could still win.
    const tries = candidates.flatMap((p) => {
      const his = men.get(p.id)!;
      const fixed = money.get(p.id)! + keep.reduce((t, k, i) => t + k * captainWith(left[i], his[i]), 0);
      return holes.filter((h) => fits(p, h.to)).map((h) => {
        const each = h.rounds.map((r, i) => {
          const man = his[i];
          if (!man) return r.exact;
          const all = points(r, h.to, man, p.positions);
          return r.bye ? Math.min(all, r.exact + man.chance * man.score) : all;
        });
        return { p, his, h, each, most: each.reduce((t, x, i) => t + keep[i] * x, fixed) };
      });
    }).sort((a, b) => b.most - a.most);
    const close: { p: SquadPlayer; h: Hole; value: number }[] = [];
    let top = -Infinity;
    for (const { p, his, h, each, most } of tries) {
      if (most < top - SAME) break;
      let value = most;
      for (let i = 0; i < each.length && value >= top - SAME; i += 1) {
        const man = his[i];
        if (h.rounds[i].bye && man) value += keep[i] * (byeWith(h.rounds[i], h.to, man, p.positions) - each[i]);
      }
      if (value < top - SAME) continue;
      top = Math.max(top, value);
      close.push({ p, h, value });
    }
    let found: Found | null = null;
    // In the order `alternatives` tries them, so a tie goes the same way.
    for (const { p, h } of close.filter((c) => c.value >= top - SAME)
      .sort((a, b) => (a.p.id === b.p.id ? holes.indexOf(a.h) - holes.indexOf(b.h) : a.p.id < b.p.id ? -1 : 1))) {
      const next: Squad = { slots: { ...h.slots, [p.id]: h.to } };
      const e = evaluate(inputs, next, setting, byId);
      const total = e.total - now.total;
      if (!found || total > found.total) {
        found = { id: p.id, total, points: e.points - now.points, money: now.cost - e.cost, squad: next };
      }
    }
    return found;
  }

  return (squad: Squad, locked: string[]): Record<string, Found | null> => {
    const now = evaluate(inputs, squad, setting, byId);
    return Object.fromEntries(Object.keys(squad.slots)
      .map((id) => [id, locked.includes(id) ? null : best(squad, id, now)]));
  };
}

/** The best swap for each player; null for a locked one, or where nobody else fits. */
export function bestSwaps(inputs: SquadInputs, squad: Squad, setting: Setting, out: string[],
                          locked: string[]): Record<string, Best | null> {
  const found = swapper(inputs, setting, out, inputs.rules.cap)(squad, locked);
  return Object.fromEntries(Object.entries(found).map(([id, f]) =>
    [id, f && { id: f.id, total: f.total, points: f.points, money: f.money }]));
}

/** The squad with the swap that adds most made, again and again until none adds more than ADDS. The solver gives each
 * player one role for the whole period, so its best squad can have one left. A squad held to a number of changes is
 * left as it is: a swap could be one too many. */
export function tidy(inputs: SquadInputs, squad: Squad, setting: Setting, limits: Limits): Squad {
  if (limits.near) return squad;
  const swaps = swapper(inputs, setting, limits.out ?? [], limits.cap ?? inputs.rules.cap);
  for (let now = squad; ;) {
    const best = Object.entries(swaps(now, limits.locked ?? [])).sort(([a], [b]) => (a < b ? -1 : 1))
      .reduce<Found | null>((b, [, f]) => (f && f.total > (b?.total ?? ADDS) ? f : b), null);
    if (!best) return now;
    now = best.squad;
  }
}

/** `squad`, a few players away from `from`, with the swaps that still help made, never more than `count` away. The
 * solver only estimates bench cover, so trades it finds can often be bettered a little, or none found where there is
 * one. Once all are used, only players bought can go again. `more`: whether there is time for another swap. */
export function polish(inputs: SquadInputs, from: Squad, squad: Squad, setting: Setting,
                       { count, out, locked }: { count: number; out: string[]; locked: string[] },
                       more: () => boolean = () => true): Squad {
  const swaps = swapper(inputs, setting, out, inputs.rules.cap);
  for (let now = squad; ;) {
    const ids = Object.keys(now.slots);
    const kept = ids.filter((id) => id in from.slots);
    const best = Object.entries(swaps(now, ids.length - kept.length >= count ? kept : locked))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .reduce<Found | null>((b, [, f]) => (f && f.total > (b?.total ?? ADDS) ? f : b), null);
    if (!best) return now;
    now = best.squad;
    if (!more()) return now;
  }
}
