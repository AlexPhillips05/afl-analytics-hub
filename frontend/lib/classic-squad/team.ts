// The visitor's own team from Round 2: the 30 going into the round and the money left over. Trades are simply who is in
// the squad now and wasn't in the team, so undoing one, or trading a player straight back, gives it back. Pure.
import type { Priced, SquadState } from "@/lib/classic-squad/state";
import type { Squad } from "@/lib/classic-squad/types";

/** `allowed`: trades for the round where the visitor put the number right; the rules' otherwise. */
export type Team = { round: number; slots: Squad["slots"]; bank: number; allowed?: number };

/** The most trades a round the page will work with. */
export const TRADES_MAX = 5;

/** Squads are changed by trades from Round 2. */
export const started = (rounds: number[]) => rounds.length > 0 && rounds[0] > 1;

export const worth = (slots: Squad["slots"], players: Priced["players"]) =>
  players.reduce((t, p) => (p.player_id in slots ? t + p.price : t), 0);

/** The most the squad on show can cost: a team's own value and bank, else the starting cap. Null: no limit, while the
 * visitor fills in a team whose prices have moved since he bought it. */
export function spendable(s: SquadState, board: Priced): number | null {
  if (s.mine && s.team) return worth(s.mine.slots, board.players) + s.bank;
  return s.mine && started(board.rounds) ? null : board.rules.cap;
}

export const traded = (team: Team, slots: Squad["slots"]) => Object.keys(slots).filter((id) => !(id in team.slots));

/** `usual`: the round's, by the rules. Below 0 when more were made by hand than allowed. */
export const tradesLeft = (s: SquadState, usual: number): number =>
  (s.team && s.mine ? (s.team.allowed ?? usual) - traded(s.team, s.mine.slots).length : 0);

/** A full squad: every line's places and the utility. */
export const placesIn = (rules: Priced["rules"]) => Object.values(rules.squad).reduce((t, n) => t + n, 1);

/** The money left with `slots` in place of the team, all at today's prices, so it holds when they move during a round.
 * Null where somebody in the team has no price now: what he was sold for is only in the bank already saved. */
export function bankOf(team: Team, slots: Squad["slots"], players: Priced["players"]): number | null {
  const priced = new Set(players.map((p) => p.player_id));
  if (!Object.keys(team.slots).every((id) => priced.has(id))) return null;
  return team.bank + worth(team.slots, players) - worth(slots, players);
}

/** The saved bank at today's prices; the same state where nothing moved. */
export function rebank(s: SquadState, { players }: Priced): SquadState {
  const now = s.mine ?? s.aside;
  const bank = s.team && now && bankOf(s.team, now.slots, players);
  return bank === null || bank === s.bank ? s : { ...s, bank };
}

/** A new round: the squad and its bank become the team. One left without its 30 was half way through a trade, which
 * can't have been made, so the team stands. Nor can more have been spent than there was: that bank is nothing.
 * Run before players no longer priced are dropped, or a finished trade would look half made. */
export function rollOver(s: SquadState, { rounds: [round], rules }: Priced): SquadState {
  const { team } = s;
  const now = s.mine ?? s.aside;
  if (!team || !now || round === undefined || round <= team.round) return s;
  const whole = Object.keys(now.slots).length === placesIn(rules);
  const slots = whole ? now.slots : team.slots;
  const bank = Math.max(whole ? s.bank : team.bank, 0);
  return { ...s, team: { round, slots, bank }, bank, ...(s.mine ? { mine: { slots } } : { aside: { slots } }) };
}
