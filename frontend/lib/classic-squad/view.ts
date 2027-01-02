// A squad as the ground and the list draw it: each line's boxes on field and on the interchange, the utility, and the
// places still empty. Pure.
import type { ClassicSquadBoard, ClassicSquadFixture, ClassicSquadPlayer } from "@/lib/api";
import { expectedGain } from "@/lib/classic-squad/edits";
import { emergencies, type Emergencies } from "@/lib/classic-squad/emergencies";
import type { Evaluation } from "@/lib/classic-squad/evaluate";
import type { Runner } from "@/lib/classic-squad/loophole";
import type { SquadState } from "@/lib/classic-squad/state";
import { CLOSE } from "@/lib/classic-squad/swaps";
import type { Best } from "@/lib/classic-squad/tidy";
import {
  AHEAD, type Game, type Line, LINES, type Rules, type Slot, type Squad, type SquadInputs, type SquadPlayer,
} from "@/lib/classic-squad/types";
import { shortName } from "@/lib/fantasy";
import { type Team, team } from "@/lib/teams";

export type Box = {
  id: string; name: string;
  short: string;                     // "J. Daicos"
  team: Team; positions: Line[]; slot: Slot; price: number;
  avg: number | null;                // the visitor's when he typed one
  score: number | null;              // what he should score in the round on show if he plays; null: bye, not projected
  chance: number | null;             // of playing in it; null: bye
  owned: number | null;              // % of AFL Fantasy's teams with him
  gain: number | null;               // expected price change, with the visitor's numbers; null: not known
  changes: (number | null)[];        // expected price change from now to the end of each round from that one on, as far
                                     // as we project (six rounds from now), with the visitor's numbers
  lastChange: number | null;         // the real one after the last round
  recent: number[];                  // his latest scores this season, latest first
  next: string | null;               // in that round: "v WBD", "@ ADE", "Bye"; null when no rounds are left
  bye: number | null;                // his next bye
  games: Game[];                     // from that round on, AHEAD of them
  mark: "C" | "VC" | null;
  emergency: Line | null;            // the line he is the emergency for in the round on show
  offFor: number | null;             // a round played: his time on ground (%), where the emergency came on for him
  close: boolean;                    // someone could come in for less than CLOSE points a round
  clear: boolean;                    // the best who could come in would cost more; neither where nobody can
  locked: boolean;                   // in our squad only: locks don't act on the visitor's
  edited: boolean;
  breakeven: number | null;          // the score that keeps his price the same
  seasonAvg: number | null;          // what he has averaged in `seasonOf`: this season, or last until it has scores
  seasonOf: number;
  past: { projected: number | null; scored: boolean } | null;     // a round played: `score` is then what he scored
  notNamed: boolean;                 // his club's team sheet is out and gives him no chance of playing
};
export type Row = { line: Line; field: (Box | null)[][]; bench: (Box | null)[] };
export type SquadView = { lines: Row[]; utility: Box | null; gone: string[] };

/** Boxes side by side on the ground. */
const ACROSS: Record<Line, number> = { DEF: 3, MID: 4, RUC: 2, FWD: 3 };

const expected = (p: SquadPlayer): (number | null)[] => p.games.slice(0, AHEAD).map((g) => g && g.chance * g.score);

/** "v WBD", "@ ADE" or "Bye"; null when there is no such round. */
export function opponentIn(fixture: ClassicSquadFixture | null | undefined): string | null {
  if (fixture === undefined) return null;
  return fixture === null ? "Bye" : `${fixture.home ? "v" : "@"} ${team(fixture.opponent).code}`;
}

/** The gain with the visitor's numbers in it. Null with price figures off (no gains or magic numbers), and for a player
 * we don't project, unless the visitor's numbers have him playing and scoring. */
function gainOf(board: ClassicSquadBoard, p: ClassicSquadPlayer, mine: SquadPlayer, edited: boolean): number | null {
  if (p.gain !== null) return mine.gain;
  const plays = mine.games.slice(0, AHEAD).some((g) => g && g.chance > 0 && g.score > 0);
  return edited && board.magic_ahead.length > 0 && plays ? mine.gain : null;
}

/** His price change from now to the end of each round left that we project prices for. */
function changesOf(board: ClassicSquadBoard, p: ClassicSquadPlayer, mine: SquadPlayer,
                   edited: boolean): (number | null)[] {
  const ours = p.gains ?? [];
  if (!edited || board.magic_ahead.length === 0) return ours;
  const games = p.games.map((g): Game => g && { chance: g[0], score: g[1] });
  const by = (all: Game[], i: number) => expectedGain(p.price, p.recent, all.slice(0, i + 1), board.magic_ahead);
  return board.rounds.slice(0, AHEAD).map((_, i) => {
    if (ours[i] != null) return ours[i] + by(mine.games, i) - by(games, i);
    return mine.games.slice(0, i + 1).some((g) => g && g.chance > 0 && g.score > 0) ? by(mine.games, i) : null;
  });
}

/** A line's boxes, in the order given, as rows on the ground and an interchange, with its empty places last. */
export function lineRow(rules: { squad: Record<string, number>; field: Record<string, number> }, line: Line, boxes: Box[],
                        side: Set<Box>): Row {
  const fill = (some: Box[], to: number) => [...some, ...new Array<null>(Math.max(0, to - some.length)).fill(null)];
  const on = fill(boxes.filter((b) => side.has(b)), rules.field[line]);
  const across = ACROSS[line];
  return {
    line, bench: fill(boxes.filter((b) => !side.has(b)), rules.squad[line] - rules.field[line]),
    field: Array.from({ length: Math.ceil(on.length / across) }, (_, i) => on.slice(i * across, (i + 1) * across)),
  };
}

/** `inputs`: the board with the visitor's numbers (toInputs). `swaps`: each player's best swap, null until known.
 * `at`: the round on show, its place in board.rounds. On field is the side for it: the captain and vice-captain, who
 * are in the side whenever they play, then the most expected points. Boxes run best first over the next AHEAD rounds,
 * whichever is on show; empty places come last. */
export function rows(board: ClassicSquadBoard, inputs: SquadInputs, squad: Squad, state: SquadState,
                     evaluation: Evaluation, swaps: Record<string, Best | null> | null, at = 0): SquadView {
  const priced = new Map(board.players.map((p) => [p.player_id, p]));
  const solver = new Map(inputs.players.map((p) => [p.id, p]));
  const figures = evaluation.rounds[at];
  const boxes: { box: Box; points: number; now: number }[] = [];
  const gone: string[] = [];
  for (const [id, slot] of Object.entries(squad.slots)) {
    const p = priced.get(id);
    const mine = solver.get(id);
    if (!p || !mine) {
      gone.push(state.names[id] ?? "A player");
      continue;
    }
    const edit = state.edits[id];
    const rounds = expected(mine);
    const game = mine.games[at] ?? null;
    const bye = mine.games.indexOf(null, at);
    const swap = swaps?.[id];
    boxes.push({
      now: game ? game.chance * game.score : 0, points: rounds.reduce<number>((t, x) => t + (x ?? 0), 0),
      box: {
        id, name: p.name, short: shortName(p.name, 0), team: team(p.team), positions: p.positions as Line[], slot,
        price: p.price, avg: edit?.average ?? p.avg, gain: gainOf(board, p, mine, edit !== undefined),
        changes: changesOf(board, p, mine, edit !== undefined).slice(at), lastChange: p.last_change ?? null,
        recent: p.recent, score: game && game.score > 0 ? game.score : null, chance: game && game.chance,
        owned: p.owned ?? null, next: opponentIn(board.fixtures[p.team]?.[at]), bye: bye < 0 ? null : board.rounds[bye], games: mine.games.slice(at, at + AHEAD),
        mark: figures?.captain === id ? "C" : figures?.vice === id ? "VC" : null,
        close: swap ? swap.total > -CLOSE : false, clear: swap ? swap.total <= -CLOSE : false,
        locked: state.mine === null && state.locked.includes(id), edited: edit !== undefined,
        breakeven: p.breakeven ?? null, seasonAvg: p.season_avg ?? null, seasonOf: board.avg_season ?? board.season,
        emergency: null, offFor: null, past: null, notNamed: at === 0 && board.sheets.includes(p.team) && p.games[0]?.[0] === 0,
      },
    });
  }
  boxes.sort((a, b) => b.points - a.points || (a.box.id < b.box.id ? -1 : 1));
  const now = new Map(boxes.map(({ box, now: points }) => [box.id, points]));
  const inSlot = (slot: Slot) => boxes.filter((b) => b.box.slot === slot).map((b) => b.box);
  const lines = LINES.map((line): Row => {
    const all = inSlot(line);
    const marked = (b: Box) => Number(b.mark !== null);
    const first = [...all].sort((a, b) => marked(b) - marked(a) || now.get(b.id)! - now.get(a.id)!);
    return lineRow(inputs.rules, line, all, new Set(first.slice(0, inputs.rules.field[line])));
  });
  const utility = inSlot("UTIL")[0] ?? null;
  const spare = [...lines.flatMap((l) => l.bench), utility].filter((b) => b !== null && now.get(b.id)! > 0) as Box[];
  spare.sort((a, b) => now.get(b.id)! - now.get(a.id)!);
  const marked = emergencies(spare, state.emergencies[board.rounds[at]]);
  for (const b of spare) b.emergency = LINES.find((l) => marked[l] === b.id) ?? null;
  return { lines, utility, gone };
}

/** The emergencies a view shows. */
export const emergenciesOn = ({ lines, utility }: SquadView): Emergencies =>
  Object.fromEntries([...lines.flatMap((l) => l.bench), utility]
    .flatMap((b) => (b?.emergency ? [[b.emergency, b.id]] : [])));

/** The squad's empty places, one entry each. */
export function openPlaces(rules: Pick<Rules, "squad">, squad: Squad): Slot[] {
  const taken = Object.values(squad.slots);
  return ([...LINES, "UTIL"] as Slot[]).flatMap((slot) => {
    const places = slot === "UTIL" ? 1 : rules.squad[slot];
    return new Array<Slot>(Math.max(0, places - taken.filter((s) => s === slot).length)).fill(slot);
  });
}

/** The vice-captain loophole could work in the coming round: somebody may be known not to be playing, and every game's
 * start is known (an older API has none). Never so before Round 1's team sheets. */
export function loopholeRound(board: ClassicSquadBoard): boolean {
  if (board.rounds.length === 0) return false;
  const games = Object.values(board.fixtures).map((f) => f[0]);
  return (board.sheets.length > 0 || games.includes(null)) && games.every((g) => g === null || Boolean(g?.start));
}

/** The squad in the coming round, as the loophole needs them. Byes come first: one of them can be made captain at any
 * time, where somebody left out locks when his club plays. */
export function runners(board: ClassicSquadBoard, inputs: SquadInputs, squad: Squad): Runner[] {
  const priced = new Map(board.players.map((p) => [p.player_id, p]));
  const men = inputs.players.flatMap((p): Runner[] => {
    const at = priced.get(p.id);
    const slot = squad.slots[p.id];
    if (!at || !slot) return [];
    const fixture = board.fixtures[at.team]?.[0];
    const start = fixture?.start ? Date.parse(fixture.start) : null;
    const chance = p.games[0]?.chance ?? 0;
    // By the sheet, not by the visitor's own number; one he says will play isn't certain either.
    const left = board.sheets.includes(at.team) && at.games[0]?.[0] === 0 && chance === 0;
    return [{ id: p.id, slot, positions: p.positions, chance, score: p.games[0]?.score ?? 0, start,
      out: fixture === null || (left && start !== null) }];
  });
  return men.sort((a, b) => Number(b.start === null) - Number(a.start === null));
}
