// Our squad on the default setting, solved once on the server so the page arrives with it. Server only.
import { createHash } from "node:crypto";

import { unstable_cache } from "next/cache";

import type { ClassicSquadBoard } from "@/lib/api";
import { answer } from "@/lib/classic-squad/answer";
import { toInputs } from "@/lib/classic-squad/inputs";
import { clock, type Highs } from "@/lib/classic-squad/solve";
import type { Setting, Squad, SquadInputs } from "@/lib/classic-squad/types";
import { SETTINGS } from "@/lib/classic-squad/value";

/** Raise when a change to the solver or its settings could change the squad: answers are kept across deployments. */
const SOLVER_VERSION = 3;

/** Seconds a page build may wait for the solver, over both steps. */
const BUDGET = 8;

/** Seconds an answer is kept, a failure too. The page is built again every few minutes, and a solve that fails on the
 * server would spend all its time again at each build, which could use up the month's processor time; kept for good, a
 * passing fault would leave every visitor's browser to solve it until the figures change. */
const KEPT = 6 * 60 * 60;

/** Loaded only when there is something to solve, and let go afterwards. */
async function load(): Promise<Highs> {
  try {
    return (await (await import("highs")).default()) as unknown as Highs;
  } catch (e) {
    console.error(e);
    throw e;
  }
}

/** The same for the same figures and setting, whatever order the players come in. Not the board's date, round and
 * sheets: the projections can change without any of them (Wednesday's injury list, a late change to a team). */
function fingerprint(inputs: SquadInputs, setting: Setting): string {
  const players = [...inputs.players].sort((a, b) => (a.id < b.id ? -1 : 1));
  return createHash("sha256").update(JSON.stringify({ ...inputs, players, setting })).digest("hex");
}

/** `final`: nothing "improve" could find beats it; otherwise the browser goes on looking. */
export type First = { squad: Squad; final: boolean };

/** A squad solved in full, then one improve can't beat with the time left. */
async function work(inputs: SquadInputs, setting: Setting): Promise<First | null> {
  const left = clock(BUDGET);
  let highs: Promise<Highs> | null = null;
  const once = () => (highs ??= load());
  const solved = await answer(
    { kind: "solve", inputs, setting, quick: true, limits: { budget: left(), whole: true } }, once);
  if (!("squad" in solved)) {
    console.error(`No first Classic squad: ${JSON.stringify(solved)}`);
    return null;
  }
  const { squad } = solved;
  const checked = await answer({ kind: "better", inputs, squad, setting, limits: { budget: left() } }, once);
  if ("squad" in checked && !checked.cut) return { squad: checked.squad, final: true };
  console.error(`First Classic squad not checked: ${"squad" in checked ? "out of time" : JSON.stringify(checked)}`);
  return { squad: "squad" in checked ? checked.squad : squad, final: false };
}

/** Null where it couldn't be solved: the page solves it in the browser instead. Kept in Next's data cache, as the page
 * is built again every few minutes and its figures change a few times a week. */
export async function firstSquad(board: ClassicSquadBoard): Promise<First | null> {
  try {
    const inputs = toInputs(board);
    const setting = SETTINGS.balanced;
    return await unstable_cache(() => work(inputs, setting),
      ["classic-first-squad", String(SOLVER_VERSION), fingerprint(inputs, setting)], { revalidate: KEPT })();
  } catch (e) {
    console.error(e);
    return null;
  }
}
