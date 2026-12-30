"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { autoPick, computerPick, engineFor, isUsersPick } from "@/lib/mock/engine";
import { claim, OWNER_KEY, readMock, readSetup, writeMock, writeSetup } from "@/lib/mock/storage";
import { isFinished, type MockDraft, type MockSetup, SIREN_MS, SPEEDS } from "@/lib/mock/types";

const TICK_MS = 250;

/**
 * The room's draft: loaded from this browser, saved on every change, run while not paused (computer picks at the
 * chosen speed, the user's clock when timed). A new draft waits for the siren first. Only one tab holds the draft: another room opening makes this one
 * read-only until `takeOver`.
 */
export function useMockDraft(season: number) {
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<MockDraft | null>(null);
  const [setup, setSetupState] = useState<MockSetup | null>(null);
  const [paused, setPaused] = useState(true);
  const [starting, setStarting] = useState(false);  // a new draft, its siren still going
  const [owned, setOwned] = useState(false);
  const [saved, setSaved] = useState(true);
  // The user's clock belongs to a pick: a new pick starts from full time without being reset.
  const [clock, setClock] = useState<{ pick: number; left: number } | null>(null);
  const [tab] = useState(() => `${Math.random()}`);

  const open = useCallback(() => {
    const found = readMock(season);
    setDraft(found);
    setSetupState(readSetup());
    setPaused(found !== null && found.picks.length > 0);   // a new draft runs after its siren, a saved one waits
    setStarting(found !== null && found.picks.length === 0);
    setOwned(true);
    setLoaded(true);
    claim(tab);
  }, [season, tab]);
  useEffect(() => {
    open(); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    const heard = (e: StorageEvent) => {
      if (e.key === OWNER_KEY && e.newValue !== null && e.newValue !== JSON.stringify(tab)) setOwned(false);
    };
    window.addEventListener("storage", heard);
    return () => window.removeEventListener("storage", heard);
  }, [open, tab]);

  const engine = useMemo(() => (draft ? engineFor(draft) : null),
    [draft?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- fixed for a draft: seed, market and league
  const change = useCallback((next: MockDraft) => {
    setDraft(next);
    setSaved(writeMock(next));
  }, []);

  /** Start `next` from its first pick, after the siren. */
  const restart = useCallback((next: MockDraft) => {
    change(next);
    setStarting(true);
    setPaused(false);
  }, [change]);
  const begin = useCallback(() => setStarting(false), []);

  const live = draft !== null && engine !== null && owned && !paused && !isFinished(draft);
  const holding = live && starting, running = live && !starting;
  useEffect(() => {
    if (!holding) return;                              // paused: Resume sounds it again from the top
    const timer = window.setTimeout(() => setStarting(false), SIREN_MS);
    return () => window.clearTimeout(timer);
  }, [holding]);

  const yours = draft !== null && isUsersPick(draft);
  const speed = SPEEDS[setup?.speed ?? "normal"];
  useEffect(() => {
    if (!running || yours) return;
    const timer = window.setTimeout(() => change(computerPick(draft, engine)), speed);
    return () => window.clearTimeout(timer);
  }, [running, yours, draft, engine, speed, change]);

  const pick = draft?.picks.length ?? 0;
  const full = (draft?.timer ?? 0) * 1000;
  const left = clock?.pick === pick ? clock.left : full;
  const ticking = running && yours && full > 0;
  useEffect(() => {
    if (!ticking) return;
    let last = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now(), gone = now - last;       // measured, so a throttled background tab stays right
      last = now;
      setClock((c) => ({ pick, left: Math.max(0, (c?.pick === pick ? c.left : full) - gone) }));
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [ticking, pick, full]);
  useEffect(() => {
    if (ticking && left === 0) change(autoPick(draft, engine)); // eslint-disable-line react-hooks/set-state-in-effect -- time ran out
  }, [ticking, left, draft, engine, change]);

  const setSetup = useCallback((next: MockSetup) => {
    setSetupState(next);
    writeSetup(next);
  }, []);
  return {
    loaded, draft, engine, setup, setSetup, change, restart, begin, starting, paused, setPaused, owned, takeOver: open, saved,
    secondsLeft: yours && full > 0 && !starting ? Math.ceil(left / 1000) : null,
  };
}
