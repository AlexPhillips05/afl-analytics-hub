"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { useSolver } from "@/components/classic/use-solver";
import type { ClassicSquadBoard } from "@/lib/api";
import { evaluate } from "@/lib/classic-squad/evaluate";
import type { First } from "@/lib/classic-squad/first";
import { toInputs } from "@/lib/classic-squad/inputs";
import { keep, type Kept, readKept } from "@/lib/classic-squad/kept";
import { pastRounds } from "@/lib/classic-squad/past";
import { compare, figures } from "@/lib/classic-squad/report";
import { type Impossible, LONGER } from "@/lib/classic-squad/solve";
import {
  type Action, dropUnknown, emptyState, type History, placed, reduce, sameSlots, type SettingName, type SquadState,
  start,
} from "@/lib/classic-squad/state";
import { readSquad, writeSquad } from "@/lib/classic-squad/storage";
import { rebank, rollOver, spendable, started, traded, tradesLeft } from "@/lib/classic-squad/team";
import type { Best } from "@/lib/classic-squad/tidy";
import type { Rules, Slot, Squad } from "@/lib/classic-squad/types";
import { SETTINGS } from "@/lib/classic-squad/value";
import { emergenciesOn, openPlaces, rows } from "@/lib/classic-squad/view";
import type { DraftNotice } from "@/lib/draft/storage";

/** Everything our squad depends on: the same key, the same squad. */
const keyOf = (s: SquadState) =>
  JSON.stringify([s.setting, [...s.locked].sort(), [...s.out].sort(), Object.entries(s.edits).sort()]);

/** Our squad and what it was solved for. `before`: the one it took over from, when a change by the visitor did it.
 * `final`: nothing "improve" could find beats it; until then the solver is asked for one like that ("better"). */
type Made = { squad: Squad; setting: SettingName; locked: string[] };
type Solved = Made & { key: string; before: Made | null; final: boolean };
type Why = Impossible | "timeout" | "load";
type Stuck = { key: string; why: Why };
type Act = Action | { type: "undo" };
type Sent = { load: SquadState } | { places: Squad["slots"] } | { act: Act; shown: Squad | null };

const NOBODY: Squad = { slots: {} };

/**
 * The Classic squad's state and everything worked out from it. It opens on `first`, our squad at Balanced from the
 * server (checked further here unless it is `final`); a squad saved in this browser replaces it after mount. Ours is
 * solved again, off the page's thread, whenever the setting, a lock, a player ruled out or an edit changes, and the old
 * one stays on show until then.
 */
export function useSquad(board: ClassicSquadBoard, first: First | null) {
  const [history, send] = useReducer(
    (h: History, a: Sent) => ("load" in a ? start(a.load) : "places" in a ? placed(h, a.places)
      : reduce(h, a.act, a.shown, board)), emptyState, start);
  const state = history.now;
  const { ask, drop } = useSolver();
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<DraftNotice>("none");
  const [gone, setGone] = useState<string[]>([]);
  const [keptRounds, setKeptRounds] = useState<Record<string, Kept>>({});
  const [solved, setSolved] = useState<Solved | null>(first && {
    key: keyOf(emptyState), ...first, setting: emptyState.setting, locked: [], before: null });
  // A better squad found after the visitor had touched the page, so it waits to be asked for (`cut`: time ran out, so
  // there may be a better one still); or the search failed or ran out of time.
  const [later, setLater] = useState<{ key: string; squad: Squad | "failed" | "timeout"; cut?: boolean } | null>(null);
  /** The key whose search the visitor asked for again after it ran out of time: it gets longer. */
  const longer = useRef<string | null>(null);
  const [stuck, setStuck] = useState<Stuck | null>(null);
  const [swaps, setSwaps] = useState<{ key: string; best: Record<string, Best | null> | null } | null>(null);
  // "Fill the rest": being worked out, or why it couldn't be. Any change clears it, and its answer is then not used.
  const [filling, setFilling] = useState<"asking" | Why | null>(null);
  const fillRun = useRef(0);
  // True once the visitor has changed something: an untouched squad isn't saved, and a saved one being opened isn't
  // reported as a change.
  const changed = useRef(false);
  const kept = useRef(new Map(first ? [[keyOf(emptyState), first]] : []));
  /** Presses and keys so far, to know whether anything was touched since. */
  const touches = useRef(0);
  const touchesAtShow = useRef(0);
  useEffect(() => {
    const count = () => { touches.current += 1; };
    window.addEventListener("pointerdown", count, true);
    window.addEventListener("keydown", count, true);
    return () => {
      window.removeEventListener("pointerdown", count, true);
      window.removeEventListener("keydown", count, true);
    };
  }, []);

  useEffect(() => {
    const saved = readSquad(board.season);
    const rolled = rollOver(saved.state, board);
    const known = dropUnknown(rolled, board.players);
    const now = rebank(known.state, board);
    const moved = rolled !== saved.state || now !== known.state;
    /* eslint-disable react-hooks/set-state-in-effect -- localStorage exists only after mount */
    if (saved.state !== emptyState) send({ load: now });
    // A new round or new prices are saved here: the visitor changed nothing, and the bank is kept at today's prices.
    setNotice(moved && !writeSquad(board.season, now) ? "unavailable" : saved.notice);
    setGone(known.gone);
    setKeptRounds(readKept(board.season));
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [board]);

  useEffect(() => {
    if (ready && changed.current && !writeSquad(board.season, state)) {
      setNotice("unavailable");
    }
  }, [board.season, ready, state]);

  // A team is bound by what it is worth and its bank, not the starting cap, and one being filled in by nothing. Every question to the solver reads it here.
  const most = spendable(state, board);
  const inputs = useMemo(() => {
    const all = toInputs(board, state.edits);
    const cap = most ?? Infinity;
    return cap === all.rules.cap ? all : { ...all, rules: { ...all.rules, cap } };
  }, [board, state.edits, most]);
  const setting = SETTINGS[state.setting];
  const key = keyOf(state);
  const ours = state.mine === null;
  const shown = state.mine ?? solved?.squad ?? null;
  const stage = !started(board.rounds) ? "start" as const : ours ? "ours" as const
    : state.team ? "team" as const : "setup" as const;
  const trades = stage === "team" && state.mine && state.team ? {
    made: traded(state.team, state.mine.slots).length, left: tradesLeft(state, board.trades?.[0] ?? 2),
    bank: state.bank,
  } : null;
  const settled = !ours || solved?.key === key;
  const empty = useMemo<Slot[]>(() => (state.mine ? openPlaces(board.rules as Pick<Rules, "squad">, state.mine) : []),
    [board.rules, state.mine]);

  // While the visitor's own squad is shown, ours forgets what changed in it last, which would read as new when it comes
  // back, and takes the better one that was waiting.
  const waiting = later !== null && later.key === solved?.key ? later.squad : null;
  const found = typeof waiting === "object" ? waiting : null;
  if (!ours && solved && (solved.before || found)) {
    setSolved({ ...solved, before: null, ...(found ? { squad: found, final: !later?.cut } : {}) });
    setLater(null);
  }

  // Our squad again, for a key it hasn't been solved for.
  const wanted = useRef(key);
  useEffect(() => {
    wanted.current = key;
    if (!ready) return;
    if (!ours || solved?.key === key) {
      drop("solve");                                           // an answer nobody is waiting for any more
      return;
    }
    if (stuck?.key === key) return;
    const show = (made: { squad: Squad; final: boolean }) => {
      touchesAtShow.current = touches.current;
      setSolved((was) => ({
        ...made, key, setting: state.setting, locked: state.locked,
        before: changed.current && was ? { squad: was.squad, setting: was.setting, locked: was.locked } : null,
      }));
      setStuck(null);
      setLater(null);
    };
    const before = kept.current.get(key);
    if (before) {
      show(before);
      return;
    }
    const limits = { locked: state.locked, out: state.out };
    void ask({ kind: "solve", inputs, setting, limits, quick: true }).then((reply) => {
      const made = "squad" in reply ? { squad: reply.squad, final: false } : null;
      if (made) kept.current.set(key, made);
      if (wanted.current !== key) return;                      // changed back meanwhile, to a squad already known
      if (made) show(made);
      else if ("impossible" in reply) setStuck({ key, why: reply.impossible });
      else if ("failed" in reply) setStuck({ key, why: reply.failed });
    });
  }, [ask, drop, inputs, key, ours, ready, setting, solved?.key, state.locked, state.out, state.setting, stuck?.key]);

  // Then one that improve can't beat. It takes over by itself only if nobody has touched anything meanwhile: boxes
  // mustn't change under a finger.
  const unsure = ours && solved?.key === key && !solved.final && waiting === null ? solved.squad : null;
  useEffect(() => {
    if (!ready || !unsure) return;
    let wanted = true;
    const limits = {
      locked: state.locked, out: state.out, ...(longer.current === key ? { budget: LONGER } : {}),
    };
    void ask({ kind: "better", inputs, squad: unsure, setting, limits }).then((reply) => {
      if (!wanted) return;
      if (!("squad" in reply)) {
        setLater({ key, squad: "failed" in reply && reply.failed === "timeout" ? "timeout" : "failed" });
        return;
      }
      const same = sameSlots(reply.squad.slots, unsure.slots);
      const made = { squad: same ? unsure : reply.squad, final: !reply.cut };
      kept.current.set(key, made);
      if (same || touches.current === touchesAtShow.current) {
        setSolved((was) => was && { ...was, ...made });
        if (reply.cut) setLater({ key, squad: "timeout" });
      } else setLater({ key, squad: reply.squad, cut: reply.cut });
    });
    return () => {
      wanted = false;
      drop("better");
    };
  }, [ask, drop, inputs, key, ready, setting, state.locked, state.out, unsure]);

  // The visitor's full squad with everyone in his best place, asked once for the same players and numbers.
  const placesKey = state.mine && empty.length === 0
    ? JSON.stringify([Object.entries(state.edits).sort(), Object.keys(state.mine.slots).sort()]) : null;
  const wantedPlaces = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || wantedPlaces.current === placesKey) return;
    wantedPlaces.current = placesKey;
    if (!placesKey || !state.mine) return;
    void ask({ kind: "arrange", inputs, squad: state.mine, setting }).then((reply) => {
      if ("squad" in reply && wantedPlaces.current === placesKey) send({ places: reply.squad.slots });
    });
  }, [ask, inputs, placesKey, ready, setting, state.mine]);

  // Each player's best swap, for the toss-up marks; not until the squad is full, as with money left over nearly everybody
  // is close. Locks and players ruled out shape our squad only.
  // Where ours can't be solved, the last one stays and can still be changed by hand.
  const halted = ours && stuck?.key === key;
  const swapsKey = shown && (settled || halted)
    ? JSON.stringify([key, ours, shown.slots, most, state.avoid]) : null;
  const wantedSwaps = useRef(swapsKey);
  useEffect(() => {
    wantedSwaps.current = swapsKey;
    if (!ready || !shown || !swapsKey || empty.length > 0 || swaps?.key === swapsKey) return;
    void ask({
      kind: "swaps", inputs, squad: shown, setting, out: ours ? state.out : state.avoid,
      locked: ours ? state.locked : [],
    }).then((reply) => {
      if (wantedSwaps.current === swapsKey) setSwaps({ key: swapsKey, best: "swaps" in reply ? reply.swaps : null });
    });
  }, [ask, empty.length, inputs, ours, ready, setting, shown, state.avoid, state.locked, state.out, swaps?.key,
    swapsKey]);
  const best = swaps?.key === swapsKey ? swaps?.best ?? null : null;

  /** The round on show: its place in board.rounds, or counted back from them (-1: the last one started). */
  const [on, setAt] = useState(board.rounds.length > 0 ? 0 : -1);
  const at = Math.max(on, 0);
  // The visitor's captains count in the figures, never in what the solver picks.
  const evaluation = useMemo(() => evaluate(inputs, shown ?? NOBODY, setting, undefined, state.captains),
    [inputs, setting, shown, state.captains]);
  const view = useMemo(() => rows(board, inputs, shown ?? NOBODY, state, evaluation, best, at),
    [at, best, board, evaluation, inputs, shown, state]);
  const played = useMemo(() => pastRounds(board, keptRounds, shown, state.captains),
    [board, keptRounds, shown, state.captains]);
  // The squad going into the next round, for looking back on it: the visitor's team, even while ours is looked at. Not
  // once it has started, in a tab left open.
  const going = state.aside ?? (settled ? shown : null);
  const full = going !== null && openPlaces(board.rules as Pick<Rules, "squad">, going).length === 0;
  useEffect(() => {
    if (!ready || !full || !board.next_start || Date.now() >= Date.parse(board.next_start)) return;
    const figured = going === shown ? evaluation : evaluate(inputs, going, setting, undefined, state.captains);
    const [next] = figured.rounds;
    if (!next) return;
    keep(board.season, next.round, {
      slots: going.slots, emergencies: emergenciesOn(rows(board, inputs, going, state, figured, null)),
      ...(next.captain ? { captain: next.captain } : {}), ...(next.vice ? { vice: next.vice } : {}),
    });
  }, [board, evaluation, full, going, inputs, ready, setting, shown, state]);
  const priced = board.ahead !== null;
  const report = useMemo(() => {
    if (!ours || !settled || !solved?.before) return null;
    const { before } = solved;
    const was = figures(evaluate(inputs, before.squad, setting, undefined, state.captains));
    return {
      ...compare({ squad: before.squad, figures: was }, { squad: solved.squad, figures: figures(evaluation) }, priced),
      setting: before.setting === solved.setting ? null : solved.setting,
      /** Who our squad was built around, if that is what changed. */
      around: solved.locked.find((id) => !before.locked.includes(id) && !(id in before.squad.slots)) ?? null,
    };
  }, [evaluation, inputs, ours, priced, setting, settled, solved, state.captains]);

  const act = useCallback((action: Act) => {
    changed.current = true;
    setGone([]);
    setNotice((n) => (n === "reset" ? "none" : n));
    if (filling === "asking") drop("solve");
    fillRun.current += 1;
    setFilling(null);
    send({ act: action, shown });
  }, [drop, filling, shown]);

  /** The best players for the empty places, keeping the visitor's. */
  const fill = useCallback(() => {
    if (!state.mine) return;
    fillRun.current += 1;
    const run = fillRun.current;
    setFilling("asking");
    const limits = { locked: Object.keys(state.mine.slots), out: state.avoid };
    void ask({ kind: "solve", inputs, setting, limits }).then((reply) => {
      if (run !== fillRun.current) return;
      if ("squad" in reply) act({ type: "swap", slots: reply.squad.slots });
      else if ("impossible" in reply) setFilling(reply.impossible);
      else if ("failed" in reply) setFilling(reply.failed);
    });
  }, [act, ask, inputs, setting, state.avoid, state.mine]);

  return {
    state, act, inputs, shown, ours,
    /** Before Round 1; then our squad, the visitor's still to be set as his team, or his team. */
    stage,
    /** Of a team, this round: trades made and left (under 0: more than allowed), and the money left over. */
    trades, settled, view, report, notice, gone, ask, drop,
    empty, filling, fill, at, setAt,
    /** Every round started, and the one on show when it is one of them. */
    played, past: on < 0 ? played.at(on) ?? null : null,
    /** The place on show among every round, those started first. */
    place: played.length + on,
    /** What the squad should score in the round on show. */
    roundPoints: shown && (evaluation.rounds[at]?.points ?? null),
    figures: shown && figures(evaluation),
    /** The last change made our squad the visitor's, other than by starting empty or going back to his team. */
    madeTheirs: state.mine !== null && state.team === null && Object.keys(state.mine.slots).length > 0
      && history.past.at(-1)?.mine === null,
    /** That change left a team kept aside behind. */
    leftTeam: state.mine !== null && state.team === null && history.past.at(-1)?.aside != null,
    /** The last change traded somebody in or out of the team. */
    justTraded: trades !== null && history.past.at(-1)?.mine != null && history.past.at(-1)?.team === state.team
      && Object.keys(history.past.at(-1)?.mine?.slots ?? {}).sort().join() !== Object.keys(shown!.slots).sort().join(),
    /** The squad on show and all its figures depend on; null while ours is being solved again. */
    swapsKey, setting,
    /** Our squad: nothing improve could find beats it ("final"), that is being checked, the check failed or ran out of
     * time, or a better squad waits for `showBetter`. Null while it is being solved. */
    search: !ours || !settled || !solved ? null : solved.final ? "final" as const : waiting ?? "checking" as const,
    showBetter: () => {
      if (!solved || !found) return;
      setSolved({ ...solved, squad: found, final: !later?.cut });
      setLater(later?.cut ? { key: later.key, squad: "timeout" } : null);
    },
    checkAgain: () => {
      if (waiting === "timeout") longer.current = key;
      setLater(null);
    },
    canUndo: history.past.length > 0,
    /** Nothing to start again from: our squad at Balanced, with no locks or edits. */
    fresh: reduce(history, { type: "startAgain" }, shown, board) === history,
    /** Why our squad couldn't be solved for the settings on show; the last one stays. */
    stuck: halted ? stuck.why : null,
    swapsKnown: best !== null,
    /** Swaps couldn't be worked out, so nobody is marked a toss-up. */
    noSwaps: swaps !== null && swaps.key === swapsKey && swaps.best === null,
    retry: useCallback(() => { setStuck(null); setSwaps(null); setFilling(null); setLater(null); }, []),
  };
}
export type SquadControl = ReturnType<typeof useSquad>;
