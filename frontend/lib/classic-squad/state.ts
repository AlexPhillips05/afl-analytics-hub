// The Classic squad page's state: whose squad is shown, the setting, locks, players ruled out and the visitor's own
// numbers, with undo. Pure. Our own squad isn't stored: `mine` is null while it is the one shown.
import type { ClassicSquadBoard, ClassicSquadPlayer } from "@/lib/api";
import type { Edit } from "@/lib/classic-squad/edits";
import type { Emergencies } from "@/lib/classic-squad/emergencies";
import type { Chosen } from "@/lib/classic-squad/evaluate";
import { bankOf, placesIn, spendable, started, type Team, traded, TRADES_MAX, worth } from "@/lib/classic-squad/team";
import type { Line, Slot, Squad } from "@/lib/classic-squad/types";
import { SETTINGS } from "@/lib/classic-squad/value";

export type SettingName = keyof typeof SETTINGS;
export type SquadState = {
  version: 1;
  mine: Squad | null;                // the visitor's squad; null: ours is shown
  setting: SettingName;
  locked: string[];                  // these two shape our squad only
  out: string[];
  edits: Record<string, Edit>;
  captains: Record<string, Chosen>;  // by round, where the visitor chose; the squad's best otherwise
  emergencies: Record<string, Emergencies>;      // by round, the same
  names: Record<string, string>;     // of the players in `mine` and `team`, to name one who is no longer priced
  team: Team | null;                 // from Round 2: the squad going into the round, which trades are counted from
  bank: number;                      // money left over, by the squad as it is now; under 0 if overspent by hand
  aside: Squad | null;               // the visitor's squad while ours is looked at, once it is a team
  hold: string[];                    // these two shape the trades suggested for a team: never out, never in
  avoid: string[];
};
export const emptyState: SquadState = {
  version: 1, mine: null, setting: "balanced", locked: [], out: [], edits: {}, captains: {}, emergencies: {}, names: {},
  team: null, bank: 0, aside: null, hold: [], avoid: [],
};

export type Action =
  | { type: "setting"; name: SettingName }
  | { type: "lock" | "unlock" | "ruleOut" | "allow"; id: string }          // of a team: hold and avoid
  | { type: "edit"; id: string; edit: Edit | null }          // both numbers as they should now be; null: use ours
  | { type: "captain"; round: number; mark: "captain" | "vice"; id: string | null }      // null: ours
  | { type: "captains"; round: number; captain: string; vice: string }
  | { type: "ourCaptains"; round: number }
  | { type: "emergency"; round: number; line: Line; id: string | null }                  // null: ours
  | { type: "swap"; slots: Squad["slots"] }                  // any whole new squad; makes it the visitor's
  | { type: "remove"; id: string }
  | { type: "add"; id: string; slot: Slot }
  | { type: "startEmpty" }
  | { type: "useOurs" }                                      // locks, players ruled out and edits stay; a team is kept
  | { type: "myTeam" }                                       // back to the team kept
  | { type: "takeOurs" }                                     // ours as it is, to change into the visitor's
  | { type: "setTeam"; bank: number }                        // the full squad on show is what he has in the game
  | { type: "editTeam" }                                     // put it right, with nothing counted as a trade
  | { type: "tradesLeft"; left: number }
  | { type: "startAgain" };                                  // everything goes

export const UNDO_LIMIT = 50;
export type History = { now: SquadState; past: SquadState[] };
export const start = (now: SquadState): History => ({ now, past: [] });

/** The parts of the board the state is checked against. */
export type Priced = {
  rounds: number[]; rules: Pick<ClassicSquadBoard["rules"], "cap" | "squad">; players: ClassicSquadPlayer[];
};

/** The highest average a visitor can enter. */
export const AVERAGE_MAX = 200;
export const validAverage = (n: unknown): n is number => typeof n === "number" && n > 0 && n <= AVERAGE_MAX;
export const validChance = (n: unknown): n is number => typeof n === "number" && n >= 0 && n <= 1;

const pick = <T>(from: Record<string, T>, keep: (id: string) => boolean): Record<string, T> =>
  Object.fromEntries(Object.entries(from).filter(([id]) => keep(id)));

/** The choices of captain that `keep` allows, with no empty rounds left. */
const captainsOf = (from: SquadState["captains"], keep: (id: string) => boolean): SquadState["captains"] =>
  Object.fromEntries(Object.entries(from).map(([round, { captain, vice }]) => [round, {
    ...(captain && keep(captain) ? { captain } : {}), ...(vice && keep(vice) ? { vice } : {}),
  }] as const).filter(([, c]) => Object.keys(c).length > 0));

/** The same for emergencies. */
const emergenciesOf = (from: SquadState["emergencies"], keep: (id: string) => boolean): SquadState["emergencies"] =>
  Object.fromEntries(Object.entries(from).map(([round, by]) =>
    [round, Object.fromEntries(Object.entries(by).filter(([, id]) => keep(id)))] as const)
    .filter(([, by]) => Object.keys(by).length > 0));

/** The state without players who are no longer priced, and the names of those who were in the visitor's squad. Run on
 * a saved state before any figure is worked out. The team keeps them, as trades and the bank are counted from it. */
export function dropUnknown(state: SquadState, players: ClassicSquadPlayer[]): { state: SquadState; gone: string[] } {
  const ids = new Set(players.map((p) => p.player_id));
  const known = (id: string) => ids.has(id);
  const gone = Object.keys((state.mine ?? state.aside)?.slots ?? {}).filter((id) => !known(id));
  if (gone.length === 0 && [...state.locked, ...state.out, ...state.hold, ...state.avoid, ...Object.keys(state.edits),
    ...[...Object.values(state.captains), ...Object.values(state.emergencies)].flatMap((c) => Object.values(c))]
    .every(known)) {
    return { state, gone: [] };
  }
  return {
    state: {
      ...state, mine: state.mine && { slots: pick(state.mine.slots, known) },
      locked: state.locked.filter(known), out: state.out.filter(known), edits: pick(state.edits, known),
      captains: captainsOf(state.captains, known), emergencies: emergenciesOf(state.emergencies, known),
      names: pick(state.names, (id) => known(id) || id in (state.team?.slots ?? {})),
      aside: state.aside && { slots: pick(state.aside.slots, known) },
      hold: state.hold.filter(known), avoid: state.avoid.filter(known),
    },
    gone: gone.map((id) => state.names[id] ?? "A player"),
  };
}

export type AddProblem = "unknown" | "in" | "position" | "full" | "price";

/** Why each player can't be added to a place, or null if he can. Places and money are counted once, so a whole list
 * can be checked. `most`: what the squad can cost; null for no limit. */
export function adder(board: Priced, squad: Squad, slot: Slot,
                      most: number | null = board.rules.cap): (id: string) => AddProblem | null {
  const byId = new Map(board.players.map((p) => [p.player_id, p]));
  const inSquad = Object.keys(squad.slots).flatMap((id) => byId.get(id) ?? []);
  const places = slot === "UTIL" ? 1 : board.rules.squad[slot as Line];
  const full = inSquad.filter((p) => squad.slots[p.player_id] === slot).length >= places;
  const left = most === null ? Infinity : most - inSquad.reduce((t, p) => t + p.price, 0);
  return (id) => {
    const player = byId.get(id);
    if (!player) return "unknown";
    if (id in squad.slots) return "in";
    if (slot !== "UTIL" && !player.positions.includes(slot)) return "position";
    if (full) return "full";
    return player.price > left ? "price" : null;
  };
}

export const sameSlots = (a: Squad["slots"], b: Squad["slots"]) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([id, slot]) => b[id] === slot);

/** The numbers to store; undefined for one out of range, null for none. */
function clean(edit: Edit | null): Edit | null | undefined {
  if (edit === null) return null;
  const { average, chance } = edit;
  if (average !== undefined && !validAverage(average)) return undefined;
  if (chance !== undefined && !validChance(chance)) return undefined;
  if (average === undefined && chance === undefined) return null;
  return { ...(average === undefined ? {} : { average }), ...(chance === undefined ? {} : { chance }) };
}

/** The next state, or the same one where the action changes nothing or isn't allowed. */
function next(s: SquadState, a: Action, shown: Squad | null, board: Priced): SquadState {
  const byId = new Map(board.players.map((p) => [p.player_id, p]));
  const known = (id: string) => byId.has(id);
  const squad: Squad = { slots: pick((s.mine ?? shown)?.slots ?? {}, known) };
  // By hand from ours it is another squad, so a team kept aside goes.
  const own = (slots: Squad["slots"]): SquadState => ({
    ...s, mine: { slots }, names: Object.fromEntries(Object.keys({ ...(s.mine ? s.team?.slots : {}), ...slots })
      .map((id) => [id, byId.get(id)?.name ?? s.names[id]])),
    ...(!s.mine ? { team: null, aside: null, bank: 0, hold: [], avoid: [] }
      : s.team ? {
        bank: bankOf(s.team, slots, board.players)
          ?? s.bank + worth(squad.slots, board.players) - worth(slots, board.players),
        hold: s.hold.filter((id) => id in slots), avoid: s.avoid.filter((id) => !(id in slots)),
      } : {}),
  });
  switch (a.type) {
    case "setting":
      return a.name === s.setting ? s : { ...s, setting: a.name };
    case "lock":
    case "ruleOut": {
      const names = s.mine ? (["hold", "avoid"] as const) : (["locked", "out"] as const);
      const [to, from] = a.type === "lock" ? names : [names[1], names[0]];
      if ((s.mine && !s.team) || !known(a.id) || s[to].includes(a.id)) return s;
      // Hold one of his, avoid one of the rest.
      if (s.mine && (a.type === "lock") !== (a.id in squad.slots)) return s;
      return { ...s, [to]: [...s[to], a.id], [from]: s[from].filter((id) => id !== a.id) };
    }
    case "unlock":
    case "allow": {
      const list = s.mine ? (a.type === "unlock" ? "hold" : "avoid") : a.type === "unlock" ? "locked" : "out";
      if ((s.mine && !s.team) || !s[list].includes(a.id)) return s;
      return { ...s, [list]: s[list].filter((id) => id !== a.id) };
    }
    case "edit": {
      const edit = clean(a.edit);
      const now = s.edits[a.id];
      if (edit === undefined || !known(a.id)) return s;
      if (now?.average === edit?.average && now?.chance === edit?.chance) return s;
      const others = pick(s.edits, (id) => id !== a.id);
      return { ...s, edits: edit ? { ...others, [a.id]: edit } : others };
    }
    case "captain": {
      const now = s.captains[a.round] ?? {};
      if ((now[a.mark] ?? null) === a.id || (a.id !== null && !(a.id in squad.slots))) return s;
      const other = a.mark === "captain" ? "vice" : "captain";
      const both = { ...(now[other] && now[other] !== a.id ? { [other]: now[other] } : {}),
        ...(a.id ? { [a.mark]: a.id } : {}) };
      return { ...s, captains: captainsOf({ ...s.captains, [a.round]: both }, () => true) };
    }
    case "captains": {
      const both = { captain: a.captain, vice: a.vice };
      const now = s.captains[a.round];
      if (a.captain === a.vice || ![a.captain, a.vice].every((id) => id in squad.slots)
        || (now?.captain === a.captain && now?.vice === a.vice)) return s;
      return { ...s, captains: { ...s.captains, [a.round]: both } };
    }
    case "ourCaptains":
      return a.round in s.captains ? { ...s, captains: pick(s.captains, (r) => r !== String(a.round)) } : s;
    case "emergency": {
      const now = s.emergencies[a.round] ?? {};
      if ((now[a.line] ?? null) === a.id || (a.id !== null && !(a.id in squad.slots))) return s;
      // One line each: chosen for another, he leaves the first.
      const others = Object.fromEntries(Object.entries(now).filter(([line, id]) => line !== a.line && id !== a.id));
      const by = { ...others, ...(a.id ? { [a.line]: a.id } : {}) };
      return { ...s, emergencies: emergenciesOf({ ...s.emergencies, [a.round]: by }, () => true) };
    }
    case "swap": {
      const slots = pick(a.slots, known);
      return sameSlots(slots, squad.slots) ? s : own(slots);
    }
    case "remove":
      return a.id in squad.slots ? own(pick(squad.slots, (id) => id !== a.id)) : s;
    case "add":
      if (!s.mine && !shown) return s;                         // nothing on screen to add him to
      // Added to ours, the squad becomes the visitor's, which from Round 2 has no limit until it is set as his team.
      return adder(board, squad, a.slot, !s.mine && started(board.rounds) ? null : spendable(s, board))(a.id)
        ? s : own({ ...squad.slots, [a.id]: a.slot });
    case "startEmpty":
      return s.mine && Object.keys(s.mine.slots).length === 0 ? s : own({});
    case "useOurs":
      if (!s.mine) return s;
      return s.team ? { ...s, mine: null, aside: s.mine } : { ...s, mine: null, names: {} };
    case "myTeam":
      return s.aside ? { ...s, mine: s.aside, aside: null } : s;
    case "takeOurs":
      return s.mine || !shown ? s : own(squad.slots);
    case "setTeam": {
      if (!s.mine || s.team || !started(board.rounds) || Object.keys(squad.slots).length !== placesIn(board.rules)
        || !Number.isFinite(a.bank) || a.bank < 0) return s;
      return { ...s, team: { round: board.rounds[0], slots: squad.slots, bank: a.bank }, bank: a.bank };
    }
    case "editTeam": {
      if (!s.mine || !s.team) return s;
      // The bank stays, to start from. With a place empty it holds the price of whoever left, who wasn't sold: then it
      // is what he had before, or unknown once he has traded too.
      const bank = Object.keys(squad.slots).length === placesIn(board.rules) ? s.bank
        : traded(s.team, squad.slots).length === 0 ? s.team.bank : 0;
      return { ...s, team: null, bank, hold: [], avoid: [] };
    }
    case "tradesLeft": {
      if (!s.mine || !s.team || !Number.isInteger(a.left) || a.left < 0 || a.left > TRADES_MAX) return s;
      const allowed = a.left + traded(s.team, squad.slots).length;
      return s.team.allowed === allowed ? s : { ...s, team: { ...s.team, allowed } };
    }
    case "startAgain": {
      const fresh = !s.mine && s.team === null && s.aside === null
        && s.setting === emptyState.setting && s.locked.length + s.out.length === 0
        && Object.keys({ ...s.edits, ...s.captains, ...s.emergencies }).length === 0;
      return fresh ? s : emptyState;
    }
  }
}

/** The visitor's same players in better places. Not a change they made, so it isn't a step for Undo. */
export function placed(h: History, slots: Squad["slots"]): History {
  const mine = h.now.mine?.slots;
  if (!mine || Object.keys(slots).length !== Object.keys(mine).length || sameSlots(slots, mine)
    || !Object.keys(slots).every((id) => id in mine)) return h;
  return { ...h, now: { ...h.now, mine: { slots } } };
}

/** `shown`: the squad on screen, which a change by hand makes the visitor's. An action that changes nothing, or isn't
 * allowed, returns the same history, so Undo never has an empty step. */
export function reduce(h: History, a: Action | { type: "undo" }, shown: Squad | null, board: Priced): History {
  if (a.type === "undo") {
    const last = h.past.at(-1);
    if (!last) return h;
    // Back to filling in his team: the money he entered is still there to correct.
    const unset = h.now.team && last.mine && !last.team;
    return { now: unset ? { ...last, bank: h.now.team!.bank } : last, past: h.past.slice(0, -1) };
  }
  const now = next(h.now, a, shown, board);
  return now === h.now ? h : { now, past: [...h.past, h.now].slice(-UNDO_LIMIT) };
}
