// The solver in a web worker, so the page never freezes. Started by components/classic/use-solver.ts, which sends one
// question at a time and waits for its answer.
import highsLoader from "highs";

import { answer } from "@/lib/classic-squad/answer";
import type { Ask } from "@/lib/classic-squad/messages";
import type { Highs } from "@/lib/classic-squad/solve";

let highs: Promise<Highs> | null = null;
const load = () => (highs ??= (highsLoader() as unknown as Promise<Highs>).catch((e) => {
  console.error(e);
  throw e;
}));

self.onmessage = async ({ data }: MessageEvent<Ask>) => {
  const reply = await answer(data, load);
  if ("failed" in reply && reply.failed === "load") highs = null;      // not loaded, or broken: start afresh next time
  self.postMessage(reply);
};
