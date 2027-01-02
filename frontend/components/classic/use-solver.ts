"use client";

import { useLayoutEffect, useState } from "react";

import type { Answer, Ask } from "@/lib/classic-squad/messages";

type Waiting = { ask: Ask; done: (a: Answer) => void };

const startWorker = () => new Worker(new URL("../../lib/classic-squad/worker.ts", import.meta.url), { type: "module" });

/** Nobody is waiting for these, so they give way to any other question. */
const inBackground = (w: Waiting) => ["improve", "better", "trades"].includes(w.ask.kind);

/** Questions for the worker, one at a time in the order asked, except that "improve", "better" and "trades" give
 * way to any other: they are put back and started again after them. A new one replaces an unanswered one of its kind,
 * whose promise then never settles. A solve can't be interrupted, so if that one is being worked on the worker is
 * ended and a new one started: that takes about a tenth of a second, while finishing the old answer could take 20
 * seconds. */
export function createSolver(start: () => Worker, onBusy: (busy: boolean) => void) {
  let worker: Worker | null = null;
  let running: Waiting | null = null;
  let waiting: Waiting[] = [];
  let open = true;

  const end = () => { worker?.terminate(); worker = null; running = null; };

  function finish(answer: Answer) {
    const { done } = running!;
    running = null;
    next();
    done(answer);
  }

  function next() {
    while (!running && waiting.length > 0) {
      running = waiting.shift()!;
      try {
        worker ??= listen(start());
        worker.postMessage(running.ask);
      } catch {
        const { done } = running;
        end();
        done({ failed: "load" });
      }
    }
    onBusy(running !== null);
  }

  function listen(made: Worker): Worker {
    made.onmessage = (e: MessageEvent<Answer>) => { if (made === worker && running) finish(e.data); };
    // Its script didn't load (offline, or an old page after a deployment), or it broke: the next question starts anew.
    made.onerror = () => {
      if (made !== worker) return;
      const failed = running;
      end();
      next();
      failed?.done({ failed: "load" });
    };
    return made;
  }

  return {
    ask: (ask: Ask) => new Promise<Answer>((done) => {
      if (!open) return;
      waiting = waiting.filter((w) => w.ask.kind !== ask.kind);
      if (running?.ask.kind === ask.kind) end();
      else if (running && inBackground(running)) {
        waiting.push(running);
        end();
      }
      waiting.push({ ask, done });
      waiting.sort((a, b) => Number(inBackground(a)) - Number(inBackground(b)));
      next();
    }),
    /** Forgets a question nobody needs the answer to any more; its promise never settles. */
    drop: (kind: Ask["kind"]) => {
      waiting = waiting.filter((w) => w.ask.kind !== kind);
      if (running?.ask.kind !== kind) return;
      end();
      next();
    },
    open: () => { open = true; },
    /** Ends the worker and forgets every question. */
    close: () => { open = false; waiting = []; end(); onBusy(false); },
  };
}

/** Swaps take a fraction of a second and don't need HiGHS, so they have a worker of their own: a solve under way, which
 * can take many seconds on a phone, never holds them up. */
const isQuick = (kind: Ask["kind"]) => kind === "swaps" || kind === "alternatives";

/** The squad solver, off the page's thread. The workers and HiGHS (1.4 MB) load on the first question. The latest
 * question of a kind wins: an earlier one's promise never settles, nor does any after the page is left. */
export function useSolver(): {
  ask: (a: Ask) => Promise<Answer>; drop: (kind: Ask["kind"]) => void; busy: boolean;
} {
  const [busy, setBusy] = useState({ quick: false, slow: false });
  const [solver] = useState(() => {
    const quick = createSolver(startWorker, (b) => setBusy((was) => (was.quick === b ? was : { ...was, quick: b })));
    const slow = createSolver(startWorker, (b) => setBusy((was) => (was.slow === b ? was : { ...was, slow: b })));
    const of = (kind: Ask["kind"]) => (isQuick(kind) ? quick : slow);
    return {
      ask: (a: Ask) => of(a.kind).ask(a), drop: (kind: Ask["kind"]) => of(kind).drop(kind),
      open: () => { quick.open(); slow.open(); }, close: () => { quick.close(); slow.close(); },
    };
  });
  // A layout effect, so it is open again before any effect that asks when React mounts twice in development.
  useLayoutEffect(() => {
    solver.open();
    return solver.close;
  }, [solver]);
  return { ask: solver.ask, drop: solver.drop, busy: busy.quick || busy.slow };
}
