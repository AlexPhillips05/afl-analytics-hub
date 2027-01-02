import { useEffect, useState } from "react";

import type { SquadControl } from "@/components/classic/use-squad";
import { type Alternative, alternatives } from "@/lib/classic-squad/swaps";

/** The five who would do best in a player's place, best first; null until known. Worked out in the worker, as it takes
 * long enough to be felt on a phone; in the page if the worker can't run, so swaps by hand still work. */
export function useAlternatives({ ask, inputs, shown, setting, swapsKey, ours, state }: SquadControl,
                                id: string): Alternative[] | null {
  const [found, setFound] = useState<{ key: string; list: Alternative[] } | null>(null);
  // While our squad is being solved again the old one is on show: nothing to compare with yet.
  const key = swapsKey && `${id} ${swapsKey}`;
  const known = found !== null && found.key === key;
  const out = ours ? state.out : null;
  useEffect(() => {
    if (!key || !shown || known) return;
    let wanted = true;
    const squad = shown;
    void ask({ kind: "alternatives", inputs, squad, setting, id, out: out ?? [] }).then((reply) => {
      if (!wanted) return;
      setFound({
        key, list: "alternatives" in reply ? reply.alternatives : alternatives(inputs, squad, id, setting, out ?? []),
      });
    });
    return () => { wanted = false; };
  }, [ask, id, inputs, key, known, out, setting, shown]);
  return known ? found.list : null;
}
