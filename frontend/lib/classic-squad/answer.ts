// One question answered, the same way in the browser's worker and on the server.
import { better } from "@/lib/classic-squad/better";
import type { Answer, Ask } from "@/lib/classic-squad/messages";
import { clock, solve, SolverTimeout, whyNot, type Highs } from "@/lib/classic-squad/solve";
import { alternatives, arrange, improvements } from "@/lib/classic-squad/swaps";
import { bestSwaps, tidy } from "@/lib/classic-squad/tidy";
import { suggest } from "@/lib/classic-squad/trades";

/** `load` gives the HiGHS instance; it isn't called for a question that doesn't need one. */
export async function answer(ask: Ask, load: () => Promise<Highs>): Promise<Answer> {
  const { inputs, setting } = ask;
  try {
    if (ask.kind === "swaps") return { swaps: bestSwaps(inputs, ask.squad, setting, ask.out, ask.locked) };
    if (ask.kind === "alternatives") {
      return { alternatives: alternatives(inputs, ask.squad, ask.id, setting, ask.out) };
    }
    let highs: Highs;
    try { highs = await load(); } catch { return { failed: "load" }; }       // whoever loads it says why
    if (ask.kind === "arrange") return { squad: arrange(highs, inputs, ask.squad, setting) };
    let cut = false;
    const onCut = () => { cut = true; };
    if (ask.kind === "improve") {
      const changes = improvements(highs, inputs, ask.squad, setting, { ...ask.limits, onCut });
      return cut ? { changes, cut } : { changes };
    }
    if (ask.kind === "trades") {
      const trades = suggest(highs, inputs, ask.squad, setting, ask.ask, { ...ask.limits, onCut });
      return cut ? { trades, cut } : { trades };
    }
    if (ask.kind === "better") {
      const squad = better(highs, inputs, ask.squad, setting, { ...ask.limits, onCut });
      return cut ? { squad, cut } : { squad };
    }
    const left = clock(ask.limits.budget);                                   // one budget for all of it
    const squad = solve(highs, inputs, setting, ask.limits);
    if (!squad) return { impossible: whyNot(highs, inputs, ask.limits) };
    const tidied = tidy(inputs, squad, setting, ask.limits);
    return { squad: ask.quick ? tidied : better(highs, inputs, tidied, setting, { ...ask.limits, budget: left() }) };
  } catch (e) {
    if (e instanceof SolverTimeout) return { failed: "timeout" };
    console.error(e);
    return { failed: "load" };
  }
}
