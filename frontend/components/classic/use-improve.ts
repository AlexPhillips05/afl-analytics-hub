import { useEffect, useState } from "react";

import type { SquadControl } from "@/components/classic/use-squad";
import { LONGER } from "@/lib/classic-squad/solve";
import type { Change } from "@/lib/classic-squad/swaps";

/** How long the squad must be left alone before changes are looked for without asking. */
const STILL_MS = 1000;

type Found = { key: string; changes: Change[] | "asking" | "failed" | "timeout"; byHand: boolean; cut?: boolean };

/** One to three changes that would help the visitor's squad (ours never has any). `auto`: looked for by themselves once
 * the squad is still; otherwise only when asked. Every other question to the solver goes ahead of this one. */
export function useImprove({ ask, drop, inputs, shown, setting, swapsKey, ours, empty }: SquadControl, auto: boolean) {
  const [found, setFound] = useState<Found | null>(null);
  const key = shown && !ours && empty.length === 0 ? swapsKey : null;
  const now = key !== null && found?.key === key ? found.changes : null;

  const cut = now !== null && found?.cut === true;

  const look = (byHand: boolean) => {
    if (!key || !shown) return;
    const limits = now === "timeout" || cut ? { budget: LONGER } : {};
    setFound({ key, changes: "asking", byHand });
    void ask({ kind: "improve", inputs, squad: shown, setting, limits }).then((reply) => {
      setFound((f) => (f?.key === key
        ? { ...f, changes: "changes" in reply ? reply.changes
          : "failed" in reply && reply.failed === "timeout" ? "timeout" : "failed",
        cut: "changes" in reply && reply.cut === true } : f));
    });
  };

  // Another squad: what is being worked out for the last one is no use.
  useEffect(() => () => {
    drop("improve");
    setFound((f) => (f?.changes === "asking" ? null : f));
  }, [drop, key]);
  useEffect(() => {
    if (!auto || !key || now !== null) return;
    const timer = window.setTimeout(() => look(false), STILL_MS);
    return () => window.clearTimeout(timer);
  });
  return {
    changes: now, look: () => look(true),
    /** Time ran out after these were found. */
    cut,
    /** The visitor asked for the answer, so a screen reader is told of it. */
    byHand: now !== null && found?.byHand === true,
  };
}
