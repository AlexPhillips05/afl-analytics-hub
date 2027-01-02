// A round already played: what the squad scored in it beside what we projected, drawn like a round to come. Pure.
import type { ClassicSquadBoard } from "@/lib/api";
import type { Kept } from "@/lib/classic-squad/kept";
import { type Emergencies, emergencies, isShort } from "@/lib/classic-squad/emergencies";
import type { Chosen } from "@/lib/classic-squad/evaluate";
import { LINES, type Line, type Slot, type Squad } from "@/lib/classic-squad/types";
import { type Box, lineRow, opponentIn, type SquadView } from "@/lib/classic-squad/view";
import { shortName } from "@/lib/fantasy";
import { team } from "@/lib/teams";

export type PastRound = {
  round: number;
  scored: boolean;                   // its scores are in
  points: number | null;             // what the squad scored
  projected: number | null;          // what we projected just before the games, on the same rules
  kept: boolean;                     // the squad this browser had going into it; false: the one on show now
  view: SquadView;
};

type Rules = ClassicSquadBoard["rules"];
type Man = {
  id: string; slot: Slot; positions: Line[]; guess: number | null; real: number | null;
  ground: number | null;             // time on ground, per cent
};
/** `on`: where each man of the side counts. `off`: who an emergency came on for. */
type Side = { on: Map<string, Line>; off: Set<string>; marked: Emergencies; points: number };
const byGuess = (a: Man, b: Man) => (b.guess ?? -1) - (a.guess ?? -1) || (a.id < b.id ? -1 : 1);

/** The side and its points by one of the two figures. A coach picks on what he expects, so the side is the best by our
 * projection of those who played; a player who missed is covered from the interchange, then by the utility. Then each
 * line's emergency, the one marked or else the best left who played, comes on for a team-mate who got under half the
 * game, if he scored more. In a bye round only the best scores count. The captain counts twice, or the vice-captain
 * where the captain missed, or got under half the game and scored less. An emergency never counts twice. */
export function sideOf(rules: Rules, bye: boolean, men: Man[], figure: "guess" | "real",
                       { captain, vice }: Chosen, chosen: Emergencies = {}): Side {
  const played = men.filter((m) => m[figure] !== null).sort(byGuess);
  const utility = played.filter((m) => m.slot === "UTIL");
  const on = new Map(LINES.flatMap((line) => {
    const side = played.filter((m) => m.slot === line).slice(0, rules.field[line]);
    const cover = side.length < rules.field[line] ? utility.findIndex((m) => m.positions.includes(line)) : -1;
    return (cover < 0 ? side : [...side, ...utility.splice(cover, 1)]).map((m) => [m.id, line] as const);
  }));
  const byId = new Map(played.map((m) => [m.id, m]));
  const marked = emergencies(played.filter((m) => !on.has(m.id)), chosen);
  const off = new Set<string>();
  if (figure === "real") {
    for (const line of LINES) {
      const his = marked[line] ? byId.get(marked[line])! : null;
      const short = [...on].filter(([, l]) => l === line).map(([id]) => byId.get(id)!).filter((m) => isShort(m.ground))
        .sort((a, b) => a.real! - b.real!)[0];
      if (!his || !short || his.real! <= short.real!) continue;
      on.delete(short.id);
      on.set(his.id, line);
      off.add(short.id);
    }
  }
  const scores = [...on.keys()].map((id) => byId.get(id)![figure]!).sort((a, b) => b - a)
    .slice(0, bye ? rules.bye_best : undefined);
  const first = captain === undefined ? undefined : byId.get(captain);
  const second = vice === undefined ? undefined : byId.get(vice);
  const twice = first && second && figure === "real" && isShort(first.ground) && second.real! > first.real! ? second
    : first ?? second;
  return { on, off, marked, points: scores.reduce((t, s) => t + s, 0) + (twice?.[figure] ?? 0) };
}

/** Every round started, from Round 1. `kept`: the squads this browser had going into them. For the others it is
 * `shown`, with the captains the visitor chose, or the two we projected highest. */
export function pastRounds(board: ClassicSquadBoard, kept: Record<string, Kept>, shown: Squad | null,
                           chosen: Record<string, Chosen>): PastRound[] {
  const byId = new Map(board.players.map((p) => [p.player_id, p]));
  return (board.past?.rounds ?? []).map(({ round, bye, scored }, i): PastRound => {
    const then = kept[round];
    const slots = then?.slots ?? shown?.slots ?? {};
    const players = Object.entries(slots).flatMap(([id, slot]) => {
      const p = byId.get(id);
      return p ? [{ p, slot }] : [];
    });
    const men = players.map(({ p, slot }): Man => ({
      id: p.player_id, slot, positions: p.positions as Line[], guess: p.past?.[i]?.[2] ?? null,
      real: p.past?.[i]?.[3] ?? null, ground: p.past?.[i]?.[4] ?? null,
    }));
    const best = men.filter((m) => m.guess !== null).sort(byGuess).map((m) => m.id);
    const mine = then ?? chosen[round] ?? {};
    const captain = mine.captain ?? best.find((id) => id !== mine.vice);
    const vice = mine.vice ?? best.find((id) => id !== captain);
    const pair = { captain, vice };
    const real = sideOf(board.rules, bye, men, "real", pair, then?.emergencies);
    const guess = sideOf(board.rules, bye, men, "guess", pair, then?.emergencies);
    const { on, off, marked } = scored ? real : guess;
    // Drawn where he counted: the utility in the line he covered, in place of somebody who wasn't on.
    const place = new Map(men.map((m) => [m.id, m.slot]));
    for (const [id, line] of on) {
      if (place.get(id) !== "UTIL") continue;
      const swap = men.find((m) => m.slot === line && !on.has(m.id));
      if (swap) place.set(swap.id, "UTIL").set(id, line);
    }
    const fixtures = board.past?.fixtures ?? {};
    const boxes = players.map(({ p }): Box => {
      const [price = null, change = null, projected = null, score = null, ground = null] = p.past?.[i] ?? [];
      return {
        id: p.player_id, name: p.name, short: shortName(p.name, 0), team: team(p.team), slot: place.get(p.player_id)!,
        positions: p.positions as Line[], price: price ?? p.price, avg: p.avg, score, chance: null,
        owned: p.owned ?? null, breakeven: null, seasonAvg: null, seasonOf: board.season, gain: null,
        changes: [change], lastChange: change, recent: [], next: opponentIn(fixtures[p.team]?.[i]), bye: null, games: [],
        mark: p.player_id === captain ? "C" : p.player_id === vice ? "VC" : null,
        emergency: LINES.find((l) => marked[l] === p.player_id) ?? null,
        offFor: off.has(p.player_id) ? ground : null,
        close: false, clear: false, locked: false, edited: false, notNamed: false, past: { projected, scored },
      };
    }).sort((a, b) => Number(on.has(b.id)) - Number(on.has(a.id))
      || (b.past!.projected ?? -1) - (a.past!.projected ?? -1) || (a.id < b.id ? -1 : 1));
    const side = (line: Line) => new Set(boxes.filter((b) => b.slot === line).slice(0, board.rules.field[line]));
    return {
      round, scored, kept: then !== undefined,
      points: scored ? real.points : null, projected: best.length ? guess.points : null,
      view: {
        lines: LINES.map((line) => lineRow(board.rules, line, boxes.filter((b) => b.slot === line), side(line))),
        utility: boxes.find((b) => b.slot === "UTIL") ?? null, gone: [],
      },
    };
  });
}
