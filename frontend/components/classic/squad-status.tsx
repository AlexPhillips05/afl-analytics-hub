import { TEXT_BUTTON } from "@/components/classic/buttons";
import { SETTING_NAMES } from "@/components/classic/labels";
import type { SquadControl } from "@/components/classic/use-squad";
import { money } from "@/lib/classic";
import { whyText } from "@/lib/classic-squad/report";
import type { Impossible } from "@/lib/classic-squad/solve";
import { shortName } from "@/lib/fantasy";

const some = (names: string[]) =>
  (names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(", "));

/** Why there is none of our squad: the locks, or too many ruled out. */
function stuckText(why: Impossible, names: Map<string, string>, locks: boolean): string {
  const text = whyText(why, names);
  if (why.kind === "few") return `No squad fits: ${text}`;
  return `${locks ? "No squad fits your locks" : "No squad fits without those ruled out"}: ${text}`;
}

const NO_SWAPS = "Suggestions aren't available right now. The squad and its figures still hold.";
const NO_SAVE = "This browser isn't saving, so your squad will be lost when you leave.";
const NO_PRICES = "Our price figures are off for now, so this squad is chosen on points alone.";

/** What to say about the squad just now, the most pressing first; null for nothing. Kept to what fits two lines on a
 * phone, as the line has no more room. */
export function statusOf(squad: SquadControl, priced: boolean, names: Map<string, string>, cap: number): string | null {
  const { stuck, filling, report, gone, empty, madeTheirs, stage, trades } = squad;
  if (stuck === "load") return "We couldn't load the solver. This is our last squad; your own changes still work.";
  if (stuck === "timeout") return "That took too long to work out, so this is the last squad we had.";
  if (stuck) return stuckText(stuck, names, squad.state.locked.length > 0);
  if (!squad.settled) return "Working out the best squad…";
  if (filling === "asking") return "Filling the empty places…";
  if (filling === "load") return "We couldn't load the solver, so add the rest yourself.";
  if (filling === "timeout") return "That took too long to work out. Add a few more players first.";
  if (filling) return `No squad fits your players: ${whyText(filling, names)}`;
  if (gone.length > 0) {
    return `No longer priced by AFL Fantasy, so out of your squad: ${some(gone)}.${
      trades ? " Edit my team puts it right." : ""}`;
  }
  if (report) {
    const { around, cameIn, cost, setting, wentOut } = report;
    if (cameIn.length === 0) return `${setting ? `${SETTING_NAMES[setting]}: the` : "The"} same 30 players.`;
    if (around) {
      const [first, ...others] = wentOut.map((id) => shortName(names.get(id) ?? "", 0));
      return `With ${shortName(names.get(around) ?? "", 0)}: ${cost}. Out: ${first}${
        others.length > 0 ? ` and ${others.length} more` : ""}.`;
    }
    return `${setting ? SETTING_NAMES[setting] : "Our new squad"}: ${cost}. ${cameIn.length} in, ${cameIn.length} out.`;
  }
  if (squad.leftTeam) return "Now this is your squad. Undo brings your team back.";
  const places = `${empty.length} ${empty.length === 1 ? "place" : "places"} empty`;
  if (stage === "setup") {
    if (empty.length > 0) return `${places}.`;
    return `${madeTheirs ? "Now your squad. " : ""}Make it match your team, then press “Set as my team”.`;
  }
  if (trades) {
    const { made, left, bank } = trades;
    if (empty.length > 0) return `${places}, ${bank < 0 ? `${money(-bank)} over` : `${money(bank)} to spend`}.`;
    if (squad.justTraded && made > 0) {
      const back = left < 0 ? "Undo one, or trade somebody back."
        : made === 1 ? "Undo or trade him back to get it back." : "Undo or trade them back to get them back.";
      return `${made} ${made === 1 ? "trade" : "trades"} made, ${
        left < 0 ? `${made + left} allowed` : left === 0 ? "none left" : `${left} left`}. ${back}`;
    }
  }
  if (empty.length > 0) {
    const left = cap - (squad.figures?.cost ?? 0);
    return `${madeTheirs ? "Now your squad. " : ""}${places}, ${
      left < 0 ? `${money(-left)} over the cap` : `${money(left)} left`}.`;
  }
  if (madeTheirs) return "Now your squad, so it won't change by itself. “Use our squad” goes back.";
  if (squad.noSwaps) return NO_SWAPS;
  if (squad.notice === "unavailable") return NO_SAVE;
  if (squad.notice === "reset") return "Your saved squad couldn't be read, so this is ours.";
  if (!priced) return NO_PRICES;
  return null;
}

/** The line between the bar and the squad. Its height is fixed, so the boxes never move under a finger. `wide`: "Fill
 * the rest" is beside the squad; otherwise it is here, in reach of an empty ground. */
export function SquadStatus({ squad, priced, names, cap, wide, loophole }: {
  squad: SquadControl; priced: boolean; names: Map<string, string>; cap: number; wide: boolean;
  /** One to use this round, and not in use yet: its panel can be out of sight. */
  loophole: boolean;
}) {
  const { stuck, filling, empty } = squad;
  const text = statusOf(squad, priced, names, cap);
  const again = stuck === "load" || stuck === "timeout" || text === NO_SWAPS;
  const locks = stuck !== null && !again;
  const blame = squad.state.locked.length > 0 && !(typeof stuck === "object" && stuck?.kind === "few");
  const button = (name: string, onClick: () => void) =>
    <>{" "}<button type="button" onClick={onClick} className={`${TEXT_BUTTON} sm:ml-1`}>{name}</button></>;
  /** To a heading further down, and the keyboard with it. */
  const goTo = (find: string) => () => {
    const heading = document.querySelector<HTMLElement>(find);
    heading?.closest("section")?.scrollIntoView({ block: "start" });
    heading?.focus({ preventScroll: true });
  };
  // Beside the two that can stand all season too.
  const quiet = text === null || text === NO_SAVE || text === NO_PRICES;
  const toTrades = quiet && !wide && squad.trades !== null && squad.trades.left > 0;
  const toLoophole = quiet && loophole;
  return (
    // Nearer the controls than the ground on phones, where the goal posts stand in the gap under it.
    <div className="h-15 text-[13px] leading-5 text-muted max-md:-mt-2 max-md:mb-2 min-[375px]:h-10 xl:h-5">
      <p role="status" className="inline font-semibold text-ink">{text}</p>
      {/* From 640px the line beside the title says so. */}
      {text === null && !toTrades && !toLoophole ? (
        <p className="sm:hidden">
          {squad.ours ? "Tap a player to lock him, swap him or change his numbers."
            : squad.stage === "team" ? "Tap a player to keep him, swap him or change his numbers."
              : "Tap a player to swap him or change his numbers."}
        </p>
      ) : null}
      {again ? button("Try again", squad.retry) : null}
      {locks ? button(blame ? "See locks" : "See who's out", () => {
        const asked = document.getElementById("classic-asked");
        asked?.scrollIntoView({ block: "nearest" });
        asked?.focus({ preventScroll: true });
      }) : null}
      {toTrades ? button("See trades", goTo("#classic-team h2")) : null}
      {toLoophole ? button("Loophole this round", goTo("#classic-loophole")) : null}
      {!wide && squad.stage === "setup" && empty.length === 0 && !again
        ? button("Go to it", goTo("#classic-team h2")) : null}
      {!wide && squad.stage !== "setup" && empty.length > 0 && filling !== "asking"
        ? button("Fill the rest", squad.fill) : null}
    </div>
  );
}
