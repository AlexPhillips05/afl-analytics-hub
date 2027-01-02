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

/** What to say about the squad just now, the most pressing first; null for nothing. Kept to what fits two lines on a
 * phone, as the line has no more room. */
export function statusOf(squad: SquadControl, priced: boolean, names: Map<string, string>, cap: number): string | null {
  const { stuck, filling, report, gone, empty, madeTheirs } = squad;
  if (stuck === "load") return "We couldn't load the solver. This is our last squad; your own changes still work.";
  if (stuck === "timeout") return "That took too long to work out, so this is the last squad we had.";
  if (stuck) return stuckText(stuck, names, squad.state.locked.length > 0);
  if (!squad.settled) return "Working out the best squad…";
  if (filling === "asking") return "Filling the empty places…";
  if (filling === "load") return "We couldn't load the solver, so add the rest yourself.";
  if (filling === "timeout") return "That took too long to work out. Add a few more players first.";
  if (filling) return `No squad fits your players: ${whyText(filling, names)}`;
  if (gone.length > 0) return `No longer priced by AFL Fantasy, so out of your squad: ${some(gone)}.`;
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
  if (empty.length > 0) {
    const left = cap - (squad.figures?.cost ?? 0);
    return `${madeTheirs ? "Now your squad. " : ""}${empty.length} ${empty.length === 1 ? "place" : "places"} empty, ${
      left < 0 ? `${money(-left)} over the cap` : `${money(left)} left`}.`;
  }
  if (madeTheirs) return "Now your squad, so it won't change by itself. “Use our squad” goes back.";
  if (squad.noSwaps) return "Suggestions aren't available right now. The squad and its figures still hold.";
  if (squad.notice === "unavailable") return "This browser isn't saving, so your squad will be lost when you leave.";
  if (squad.notice === "reset") return "Your saved squad couldn't be read, so this is ours.";
  if (!priced) return "Our price figures are off for now, so this squad is chosen on points alone.";
  return null;
}

/** The line between the bar and the squad. Its height is fixed, so the boxes never move under a finger. `wide`: "Fill
 * the rest" is beside the squad; otherwise it is here, in reach of an empty ground. */
export function SquadStatus({ squad, priced, names, cap, wide }: {
  squad: SquadControl; priced: boolean; names: Map<string, string>; cap: number; wide: boolean;
}) {
  const { stuck, filling, empty } = squad;
  const again = stuck === "load" || stuck === "timeout" || (squad.noSwaps && !filling && empty.length === 0);
  const locks = stuck !== null && !again;
  const blame = squad.state.locked.length > 0 && !(typeof stuck === "object" && stuck?.kind === "few");
  const button = (name: string, onClick: () => void) =>
    <>{" "}<button type="button" onClick={onClick} className={`${TEXT_BUTTON} sm:ml-1`}>{name}</button></>;
  const text = statusOf(squad, priced, names, cap);
  return (
    // Nearer the controls than the ground on phones, where the goal posts stand in the gap under it.
    <div className="h-15 text-[13px] leading-5 text-muted max-md:-mt-2 max-md:mb-2 min-[375px]:h-10 xl:h-5">
      <p role="status" className="inline font-semibold text-ink">{text}</p>
      {/* From 640px the line beside the title says so. */}
      {text === null ? (
        <p className="sm:hidden">
          {squad.ours ? "Tap a player to lock him, swap him or change his numbers."
            : "Tap a player to swap him or change his numbers."}
        </p>
      ) : null}
      {again ? button("Try again", squad.retry) : null}
      {locks ? button(blame ? "See locks" : "See who's out", () => {
        const asked = document.getElementById("classic-asked");
        asked?.scrollIntoView({ block: "nearest" });
        asked?.focus({ preventScroll: true });
      }) : null}
      {!wide && empty.length > 0 && filling !== "asking" ? button("Fill the rest", squad.fill) : null}
    </div>
  );
}
