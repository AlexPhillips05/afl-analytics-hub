// The API's squad board as the solver's inputs, with any numbers the visitor typed. Pure.
import type { ClassicSquadBoard } from "@/lib/api";
import { withEdit, type Edit } from "@/lib/classic-squad/edits";
import type { Line, SquadInputs } from "@/lib/classic-squad/types";

export function toInputs(board: ClassicSquadBoard, edits: Record<string, Edit> = {}): SquadInputs {
  const { cap, squad, field, bye_rounds: byeRounds, bye_best: byeBest } = board.rules;
  return {
    rules: { cap, squad: squad as Record<Line, number>, field: field as Record<Line, number>, byeRounds, byeBest },
    rounds: board.rounds,
    magic: board.magic ?? 1,                           // off: every gain is 0 too, so it only mustn't divide by 0
    players: board.players.map((p) => withEdit({
      id: p.player_id, positions: p.positions as Line[], price: p.price, gain: p.gain ?? 0,
      games: p.games.map((g) => g && { chance: g[0], score: g[1] }),
    }, edits[p.player_id], p.recent, board.magic_ahead)),
  };
}
