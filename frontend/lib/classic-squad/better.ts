// Our squad made one that "Improve this squad" can't beat. Pure apart from HiGHS.
import { clock, SolverTimeout, type Highs, type Limits } from "@/lib/classic-squad/solve";
import { arrange, improvements } from "@/lib/classic-squad/swaps";
import { tidy } from "@/lib/classic-squad/tidy";
import type { Setting, Squad, SquadInputs } from "@/lib/classic-squad/types";

/** The squad with the change of up to three players that adds most made, then tidied, until none is worth making. The
 * solver only estimates what bench cover is worth, so its best squad can have one left. Out of time, it gives what it
 * has so far and calls `onCut`, or throws SolverTimeout where the limits ask for a `whole` answer. */
export function better(highs: Highs, inputs: SquadInputs, squad: Squad, setting: Setting, limits: Limits = {}): Squad {
  if (limits.near) return squad;
  const left = clock(limits.budget);
  let now = squad;
  try {
    for (;;) {
      // A look cut short isn't reported: what it found is taken, and the next look says whether there was time.
      const most = improvements(highs, inputs, now, setting, { ...limits, budget: left(), onCut: undefined }).at(-1);
      if (!most) return arrange(highs, inputs, now, setting, { ...limits, budget: left() });
      now = tidy(inputs, most.squad, setting, limits);
    }
  } catch (e) {
    if (!(e instanceof SolverTimeout) || limits.whole) throw e;
    limits.onCut?.();
    return now;
  }
}
