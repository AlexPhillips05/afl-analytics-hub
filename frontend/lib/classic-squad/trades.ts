// Which trades to make this round: the best set, the best with one fewer, and sets without the best buys. Each is the
// solver's best whole squad a few changes away, so pairs, positions and byes are weighed together. Pure apart
// from HiGHS.
import { evaluate } from "@/lib/classic-squad/evaluate";
import { clock, solve, SolverTimeout, type Highs, type Limits } from "@/lib/classic-squad/solve";
import { arrange, placings } from "@/lib/classic-squad/swaps";
import { polish } from "@/lib/classic-squad/tidy";
import type { Setting, Squad, SquadInputs, SquadPlayer } from "@/lib/classic-squad/types";
import { CASH, ELITE } from "@/lib/classic-squad/value";

/** `alone`: the squad with only this trade made; null where it can't be made by itself. */
export type Trade = { out: string; in: string; alone: Squad | null };
/** `total`, `points`: what it adds, in points a round, with and without money. */
export type TradeSet = { trades: Trade[]; squad: Squad; total: number; points: number; bank: number };
export type Trades = { best: TradeSet | null; fewer: TradeSet | null; others: TradeSet[] };
/** `inputs.rules.cap` is the squad's value plus the bank. `count`: trades left. */
export type TradeAsk = { count: number; locked: string[]; out: string[] };

/** Other sets looked for, each without the best buy of those before it. */
const OTHERS = 3;
/** Less than this a round is nothing: rounding, or a tie. */
const SOME = 0.05;

/** The inputs with a dollar spent counted as a loss of `rate` dollars of price change, so money kept is worth that. */
export function withCash(inputs: SquadInputs, setting: Setting, rate: number = CASH): SquadInputs {
  if (rate === 0) return inputs;
  return { ...inputs, players: inputs.players.map((p) => {
    const share = p.price / inputs.magic >= ELITE ? setting.elite : 1;       // undone again by moneyValue
    return { ...p, gain: p.gain - (rate * p.price) / share };
  }) };
}

const orders = <T,>(xs: T[]): T[][] =>
  (xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((o) => [x, ...o])));

/** How many team-mates would have to change place. */
const moved = (from: Squad, to: Squad) =>
  Object.keys(from.slots).filter((id) => id in to.slots && to.slots[id] !== from.slots[id]).length;

/** The same trades with the fewest team-mates changing place. The solver may shuffle them for next to nothing, and each
 * move is one more thing to do in AFL Fantasy, so it has to add SOME. Trades that only fit together stay as found. */
function settle(inputs: SquadInputs, from: Squad, to: Squad, setting: Setting, more: () => boolean): Squad {
  if (moved(from, to) === 0) return to;
  const byId = new Map(inputs.players.map((p) => [p.id, p]));
  const gone = Object.keys(from.slots).filter((id) => !(id in to.slots)).sort();
  const came = Object.keys(to.slots).filter((id) => !(id in from.slots)).sort();
  const ways = new Map<string, Squad>();
  for (const first of orders(gone)) {
    for (const order of orders(came)) {
      first.reduce((made, out, i) => made.flatMap((s) => placings(s, out, byId.get(order[i]) as SquadPlayer, byId)), [from])
        .forEach((s) => ways.set(Object.entries(s.slots).sort(([a], [b]) => (a < b ? -1 : 1)).join(), s));
    }
  }
  const good = (s: Squad) => evaluate(inputs, s, setting, byId).total - SOME * moved(from, s);
  let [best, most] = [to, good(to)];
  for (const s of [...ways.values()].sort((a, b) => moved(from, a) - moved(from, b))) {
    if (!more()) break;
    const now = good(s);
    if (now > most) [best, most] = [s, now];
  }
  return best;
}

/** Who goes for whom, for the page: the pairing with the most trades that can be made alone, then the most they add. */
function pairUp(inputs: SquadInputs, from: Squad, to: Squad, setting: Setting): Trade[] {
  const byId = new Map(inputs.players.map((p) => [p.id, p]));
  const price = (id: string) => byId.get(id)?.price ?? 0;
  const gone = Object.keys(from.slots).filter((id) => !(id in to.slots)).sort();
  const came = Object.keys(to.slots).filter((id) => !(id in from.slots)).sort();
  const now = evaluate(inputs, from, setting, byId);
  const tried = new Map<string, { squad: Squad; total: number } | null>();
  const alone = (out: string, next: string) => {
    const key = `${out} ${next}`;
    if (!tried.has(key)) {
      const fits = now.cost - price(out) + price(next) <= inputs.rules.cap;
      const all = (fits ? placings(from, out, byId.get(next) as SquadPlayer, byId) : [])
        .map((squad) => ({
          squad, total: evaluate(inputs, squad, setting, byId).total - now.total - SOME * moved(from, squad) }));
      tried.set(key, all.reduce<(typeof all)[number] | null>((b, x) => (!b || x.total > b.total ? x : b), null));
    }
    return tried.get(key)!;
  };
  let best: { made: Trade[]; can: number; total: number } | null = null;
  for (const order of orders(came)) {
    const each = gone.map((out, i) => ({ out, in: order[i], found: alone(out, order[i]) }));
    const can = each.filter((e) => e.found).length;
    const total = each.reduce((t, e) => t + (e.found?.total ?? 0), 0);
    if (!best || can > best.can || (can === best.can && total > best.total + 1e-9)) {
      best = { can, total, made: each.map((e) => ({ out: e.out, in: e.in, alone: e.found?.squad ?? null })) };
    }
  }
  return best!.made;
}

/** The best set of at most `count` trades, or null if none adds anything. `squad` must be full.
 * `quick`: go from the solver's answer only, unless it has none. */
export function bestTrades(highs: Highs, asked: SquadInputs, squad: Squad, setting: Setting,
                           { count, locked, out }: TradeAsk, limits: Limits = {}, cash?: number,
                           quick = false): TradeSet | null {
  if (count <= 0) return null;
  const inputs = withCash(asked, setting, cash);
  const left = clock(limits.budget);
  let found: Squad | null = null;
  let late: SolverTimeout | null = null;
  try {
    found = solve(highs, inputs, setting, {
      ...limits, locked, out, near: { from: Object.keys(squad.slots), changes: count }, like: squad,
    });
  } catch (e) {
    if (!(e instanceof SolverTimeout) || limits.whole) throw e;
    late = e;
  }
  // The solver sees trades that only work together; going one exact swap at a time sees bench cover. The better of both.
  const now = evaluate(inputs, squad, setting);
  const more = () => left() > 0 || (limits.onCut?.(), false);
  const sets = [...(found ? [found] : []), ...(quick && found ? [] : [squad])]
    .map((s) => polish(inputs, squad, s, setting, { count, out, locked }, more))
    .map((s) => [s, evaluate(inputs, s, setting)] as const)
    .filter(([s, e]) => e.cost <= inputs.rules.cap && Object.keys(s.slots).some((id) => !(id in squad.slots)));
  if (sets.length === 0) {
    if (late) throw late;
    return null;
  }
  if (late) limits.onCut?.();
  const next = settle(inputs, squad, sets.reduce((x, y) => (y[1].total > x[1].total ? y : x))[0], setting, more);
  const then = evaluate(inputs, next, setting);
  if (then.total - now.total < SOME) return null;
  return {
    trades: pairUp(inputs, squad, next, setting), squad: next, total: then.total - now.total,
    points: then.points - now.points, bank: inputs.rules.cap - then.cost,
  };
}

/** Everything the page offers. Out of time, it gives what it found and calls `onCut`, or throws SolverTimeout if that
 * is nothing. */
export function suggest(highs: Highs, inputs: SquadInputs, current: Squad, setting: Setting, ask: TradeAsk,
                        limits: Limits = {}, cash?: number): Trades {
  const left = clock(limits.budget);
  let cut = false;
  const look = (count: number, without: string[], quick = true) => {
    if (left() < 1) throw new SolverTimeout("no time for more trades");
    return bestTrades(highs, inputs, squad, setting, { ...ask, count, out: [...ask.out, ...without] },
      { ...limits, budget: left(), onCut: () => { cut = true; } }, cash, quick);
  };
  const squad = arrange(highs, inputs, current, setting, { ...limits, budget: left() });
  const first = look(ask.count, [], false);
  if (!first) {
    if (cut) throw new SolverTimeout("no time to look at every trade");
    return { best: null, fewer: null, others: [] };
  }
  const sets = [first];
  let fewer: TradeSet | null = null;
  try {
    if (first.trades.length > 1) fewer = look(first.trades.length - 1, []);
    for (const without: string[] = []; sets.length <= OTHERS;) {
      without.push(topBuy(inputs, sets[sets.length - 1]));
      const next = look(ask.count, without);
      if (!next) break;
      sets.push(next);
    }
  } catch (e) {
    if (!(e instanceof SolverTimeout)) throw e;
    cut = true;
  }
  if (cut) limits.onCut?.();
  // A later set can turn out better than the first: neither way of looking sees everything.
  const asGood = fewer !== null && fewer.total >= first.total;
  const [best, ...rest] = [...sets, ...(fewer && asGood ? [fewer] : [])].sort((x, y) => y.total - x.total)
    .filter((s, i, all) => all.findIndex((x) => sameTrades(x, s)) === i);
  const smaller = fewer && !asGood && fewer.trades.length < best.trades.length ? fewer : null;
  return { best, fewer: smaller, others: rest.filter((s) => !smaller || !sameTrades(s, smaller)).slice(0, OTHERS) };
}

/** Sets looked for in different ways can be the same one: shown once. */
const sameTrades = (a: TradeSet, b: TradeSet) => Object.keys(a.squad.slots).every((id) => id in b.squad.slots);

/** The player in with the most expected points over the rounds left. */
function topBuy(inputs: SquadInputs, set: TradeSet): string {
  const points = (id: string) => inputs.players.find((p) => p.id === id)!.games
    .reduce((t, g) => t + (g ? g.chance * g.score : 0), 0);
  return [...set.trades].sort((a, b) => points(b.in) - points(a.in) || (a.in < b.in ? -1 : 1))[0].in;
}
