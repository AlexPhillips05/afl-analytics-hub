// Why a trade is suggested, each way: one fact we hold, the first that applies. Pure.
import type { ClassicSquadBoard } from "@/lib/api";
import { money } from "@/lib/classic";
import { AHEAD, type Squad, type SquadInputs, type SquadPlayer } from "@/lib/classic-squad/types";

const SOON = 2;                     // a bye this many rounds ahead is a reason
const DOUBT = 0.6;                  // less likely to play than this is
const FALL = 15;                    // a breakeven this far over his projection means a clear fall
const RISE = 30_000;
const BETTER = 5;                   // points a game

const on = (p: SquadPlayer) => p.games.filter((g) => g !== null && g.score > 0) as { chance: number; score: number }[];
/** What he should average over his games left, if he plays. */
const average = (p: SquadPlayer) => on(p).reduce((t, g) => t + g.score, 0) / Math.max(on(p).length, 1);
const find = (inputs: SquadInputs, id: string) => inputs.players.find((p) => p.id === id)!;

export function whyOut(board: ClassicSquadBoard, inputs: SquadInputs, slots: Squad["slots"], id: string): string {
  const p = find(inputs, id);
  const about = board.players.find((x) => x.player_id === id)!;
  const [next] = p.games;
  if (next && next.chance === 0 && board.sheets.includes(about.team)) return `Not named for Round ${board.rounds[0]}`;
  if (next && next.chance < DOUBT) return `${Math.round(next.chance * 100)}% to play Round ${board.rounds[0]}`;
  const bye = p.games.slice(0, SOON).indexOf(null);
  if (bye >= 0) return `Bye in Round ${board.rounds[bye]}`;
  // A named player we have no projection for has a score of 0, which says nothing about his price.
  if (about.breakeven != null && next && next.score > 0 && board.ahead !== null && about.breakeven >= next.score + FALL) {
    return `Price about to fall: breakeven ${Math.round(about.breakeven)}, projected ${Math.round(next.score)}`;
  }
  const mine = average(p);
  const line = slots[id];
  const mates = inputs.players.filter((x) => x.id !== id && slots[x.id] === line);
  const lowest = line !== "UTIL" && mates.length > 0 && mates.every((x) => average(x) > mine);
  return `Projected ${Math.round(mine)}${lowest ? `, lowest on your ${line} line` : ""}`;
}

export function whyIn(board: ClassicSquadBoard, inputs: SquadInputs, id: string, out: string): string {
  const [p, gone] = [find(inputs, id), find(inputs, out)];
  const more = average(p) - average(gone);
  const projected = `Projected ${average(p).toFixed(1)}`;
  if (more >= BETTER) return `${projected}, +${Math.round(more)} a game`;
  if (board.ahead !== null && p.gain >= RISE) return `Price rising: +${money(p.gain)} by Round ${board.ahead}`;
  const byes = board.rounds.map((r, i) => [r, i]).filter(([r]) => inputs.rules.byeRounds.includes(r)).slice(0, AHEAD);
  const [last, at] = byes[byes.length - 1] ?? [0, -1];
  if (!p.games.slice(0, at + 1).includes(null) && byes.some(([, i]) => gone.games[i] === null)) {
    return `No bye up to Round ${last}`;
  }
  if (gone.price - p.price >= RISE) return `${projected}, frees ${money(gone.price - p.price)}`;
  return projected;
}
