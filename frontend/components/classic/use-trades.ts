import { useEffect, useRef, useState } from "react";

import type { SquadControl } from "@/components/classic/use-squad";
import { LONGER } from "@/lib/classic-squad/solve";
import type { Trades } from "@/lib/classic-squad/trades";

/** As for "improve": how long the team must be left alone before trades are looked for without asking. */
const STILL_MS = 1000;

type Found = { key: string; trades: Trades | "asking" | "failed" | "timeout"; byHand: boolean; cut?: boolean };

/** The trades worth making for the visitor's team, while he has any left. `auto`: looked for by themselves once it is
 * still; otherwise only when asked. It gives way to any other question to the solver. */
export function useTrades(squad: SquadControl, auto: boolean) {
  const { act, ask, drop, inputs, shown, setting, stage, swapsKey, empty, state, trades } = squad;
  const [found, setFound] = useState<Found | null>(null);
  const left = trades?.left ?? 0;
  const key = stage === "team" && shown && swapsKey && empty.length === 0 && left > 0
    ? JSON.stringify([swapsKey, left, state.hold, state.avoid]) : null;
  const now = key !== null && found?.key === key ? found.trades : null;
  const cut = now !== null && found?.cut === true;
  /** "Not him" was pressed, which asks for trades without him, on a phone too. */
  const again = useRef(false);

  const look = (byHand: boolean) => {
    if (!key || !shown) return;
    const limits = now === "timeout" || cut ? { budget: LONGER } : {};
    setFound({ key, trades: "asking", byHand });
    void ask({
      kind: "trades", inputs, squad: shown, setting, limits,
      ask: { count: left, locked: state.hold, out: state.avoid.filter((id) => !(id in shown.slots)) },
    }).then((reply) => {
      setFound((f) => (f?.key === key
        ? { ...f, trades: "trades" in reply ? reply.trades
          : "failed" in reply && reply.failed === "timeout" ? "timeout" : "failed",
        cut: "trades" in reply && reply.cut === true } : f));
    });
  };

  // Another team: what is being worked out for the last one is no use.
  useEffect(() => () => {
    drop("trades");
    setFound((f) => (f?.trades === "asking" ? null : f));
  }, [drop, key]);
  useEffect(() => {
    if (!key || now !== null) return;
    const asked = again.current;
    if (!auto && !asked) return;
    const timer = window.setTimeout(() => { again.current = false; look(asked); }, asked ? 0 : STILL_MS);
    return () => window.clearTimeout(timer);
  });
  return {
    found: now, look: () => look(true),
    /** Never trade him in; the rest are looked for again. */
    notHim: (id: string) => {
      again.current = true;
      act({ type: "ruleOut", id });
    },
    /** Time ran out after these were found. */
    cut,
    /** The visitor asked for the answer, so a screen reader is told of it. */
    byHand: now !== null && found?.byHand === true,
  };
}
export type TradesFound = ReturnType<typeof useTrades>;
