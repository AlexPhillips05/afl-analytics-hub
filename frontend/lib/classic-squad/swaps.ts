// Who else could take a player's place, and the few changes that would help a squad most. Pure apart from HiGHS.
import { evaluate, type Evaluation } from "@/lib/classic-squad/evaluate";
import { clock, solve, SolverTimeout, type Highs, type Limits } from "@/lib/classic-squad/solve";
import type { Line, Setting, Slot, Squad, SquadInputs, SquadPlayer } from "@/lib/classic-squad/types";
import { keepWeights, moneyValue, pointsValue } from "@/lib/classic-squad/value";

/** Changes worth less than this many points a round aren't suggested. */
export const WORTH = 1;
/** A pick whose absence would cost the whole squad less than this many points a round is a close call. */
export const CLOSE = 5;
/** Candidates worked out in full for a place, by what each is worth alone. */
export const TRIED = 60;

export type Alternative = { id: string; slots: Squad["slots"]; total: number; points: number; money: number };

/** Every way `next` can come in for `gone`: into his place, or with one team-mate moving line to make room. */
export function placings(squad: Squad, gone: string, next: SquadPlayer, byId: Map<string, SquadPlayer>): Squad[] {
  const free = squad.slots[gone];
  const rest = Object.fromEntries(Object.entries(squad.slots).filter(([id]) => id !== gone)) as Record<string, Slot>;
  const fits = (p: SquadPlayer, slot: Slot) => slot === "UTIL" || p.positions.includes(slot as Line);
  const out: Squad[] = fits(next, free) ? [{ slots: { ...rest, [next.id]: free } }] : [];
  for (const [id, slot] of Object.entries(rest)) {
    if (slot !== free && fits(next, slot) && fits(byId.get(id)!, free)) {
      out.push({ slots: { ...rest, [id]: free, [next.id]: slot } });
    }
  }
  return out;
}

/** The most a replacement can cost. Over the cap, anyone no dearer than the player leaving will do. */
export const roomFor = (cap: number, cost: number, price: number) => Math.max(cap - cost + price, price);

/** The best replacements for a player, each with what the swap does to the squad (points a round, and dollars left). */
export function alternatives(inputs: SquadInputs, squad: Squad, id: string, setting: Setting, out: string[] = [],
                             cap: number = inputs.rules.cap, count = 5): Alternative[] {
  const byId = new Map(inputs.players.map((p) => [p.id, p]));
  const now = evaluate(inputs, squad, setting, byId);
  const room = roomFor(cap, now.cost, byId.get(id)!.price);
  const keep = keepWeights(inputs.rounds.length);
  const worth = (p: SquadPlayer) => pointsValue(p, keep) + moneyValue(p, keep, inputs.magic, setting);
  const found: Alternative[] = [];
  const candidates = inputs.players.filter((p) => !(p.id in squad.slots) && !out.includes(p.id) && p.price <= room)
    .filter((p) => placings(squad, id, p, byId).length > 0)
    .sort((a, b) => worth(b) - worth(a) || (a.id < b.id ? -1 : 1)).slice(0, TRIED);
  for (const p of candidates) {
    let best: { squad: Squad; e: Evaluation } | null = null;
    for (const s of placings(squad, id, p, byId)) {
      const e = evaluate(inputs, s, setting, byId);
      if (!best || e.total > best.e.total) best = { squad: s, e };
    }
    found.push({
      id: p.id, slots: best!.squad.slots, total: best!.e.total - now.total, points: best!.e.points - now.points,
      money: now.cost - best!.e.cost,
    });
  }
  return found.sort((a, b) => b.total - a.total || (a.id < b.id ? -1 : 1)).slice(0, count);
}

export type Change = { out: string[]; in: string[]; squad: Squad; total: number; points: number };

/** The same players in their best places, or the squad itself if that is no better or it isn't full. */
export function arrange(highs: Highs, inputs: SquadInputs, squad: Squad, setting: Setting,
                        { budget, whole, onCut }: Limits = {}): Squad {
  const from = Object.keys(squad.slots);
  if (from.length < places(inputs)) return squad;
  const mine = { ...inputs, players: inputs.players.filter((p) => p.id in squad.slots) };
  const cap = mine.players.reduce((t, p) => t + p.price, 0) + 1000;         // already owned: the cap isn't in question
  const next = solve(highs, mine, setting, { near: { from, changes: 0 }, cap, budget, whole, onCut });
  return next && evaluate(mine, next, setting).total > evaluate(mine, squad, setting).total + 1e-9 ? next : squad;
}

const places = (inputs: SquadInputs) => Object.values(inputs.rules.squad).reduce((a, b) => a + b, 0) + 1;

/** The best squads one, two and three changes away, where each adds enough to be worth it, measured against the squad
 * with its own players in their best places. None for a squad that isn't full. Short of time it gives those it found,
 * and calls `onCut`, unless the limits ask for a `whole` answer; it throws SolverTimeout if it found none: no answer is
 * not "none". */
export function improvements(highs: Highs, inputs: SquadInputs, current: Squad, setting: Setting,
                             asked: Limits = {}): Change[] {
  let cut = false;
  const limits: Limits = { ...asked, onCut: () => { cut = true; } };
  const from = Object.keys(current.slots);
  if (from.length < places(inputs)) return [];
  const left = clock(limits.budget);
  const squad = arrange(highs, inputs, current, setting, limits);
  const now = evaluate(inputs, squad, setting);
  const found: Change[] = [];
  for (const changes of [1, 2, 3]) {
    let next: Squad | null;
    try {
      if (left() < 1) throw new SolverTimeout("no time for more changes");
      next = solve(highs, inputs, setting, { ...limits, budget: left(), near: { from, changes }, like: squad });
    } catch (e) {
      if (!(e instanceof SolverTimeout) || limits.whole || found.length === 0) throw e;
      cut = true;
      break;                                                   // what it had time for
    }
    if (!next) continue;
    const gone = from.filter((id) => !(id in next.slots));
    if (gone.length === 0) continue;                           // only places differ
    const e = evaluate(inputs, next, setting);
    const total = e.total - now.total;
    if (total < WORTH || (found.length > 0 && total < found[found.length - 1].total + WORTH)) continue;
    found.push({
      out: gone, in: Object.keys(next.slots).filter((id) => !(id in squad.slots)),
      squad: next, total, points: e.points - now.points,
    });
  }
  if (cut && found.length === 0) throw new SolverTimeout("no time to look at every change");
  if (cut) asked.onCut?.();
  return found;
}
