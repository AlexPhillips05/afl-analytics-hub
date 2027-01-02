import { PANEL_BUTTON, TEXT_BUTTON } from "@/components/classic/buttons";
import { FOCUS_HOME } from "@/components/classic/keep-focus";
import { useImprove } from "@/components/classic/use-improve";
import type { SquadControl } from "@/components/classic/use-squad";
import type { ClassicSquadBoard } from "@/lib/api";
import { money } from "@/lib/classic";
import { evaluate } from "@/lib/classic-squad/evaluate";
import { compare, figures, signed } from "@/lib/classic-squad/report";
import type { Squad } from "@/lib/classic-squad/types";

const NO_TIME = "We ran out of time looking for changes, so there may be some worth making.";
const CUT = "We ran out of time before looking at every change, so there may be better ones.";

/**
 * One, two or three changes that would help the visitor's squad, or that there are none; for a squad with empty places,
 * "Fill the rest". Ours has none to offer: it was solved until nothing was worth changing. On a wide
 * screen it looks by itself once the squad is still; on a phone it waits to be asked (`auto`). How little separates
 * good squads is always said here, beside the squad.
 */
export function ImprovePanel({ board, squad, names, auto, onApply }: {
  board: ClassicSquadBoard; squad: SquadControl; names: Map<string, string>; auto: boolean;
  onApply: (slots: Squad["slots"]) => void;
}) {
  const { changes, cut, look, byHand } = useImprove(squad, auto);
  const { shown, empty, view, stuck, swapsKnown, search } = squad;
  const list = (ids: string[]) => ids.map((id) => names.get(id)).join(", ");
  const boxes = [...view.lines.flatMap((l) => [...l.field.flat(), ...l.bench]), view.utility].filter((b) => b !== null);
  const close = boxes.filter((b) => b.close).length;
  const over = squad.figures ? squad.figures.cost - board.rules.cap : 0;

  const fill = (
    <>
      <p className="mt-1 text-muted">Our best players for the empty places, keeping yours.</p>
      <button type="button" className={`${PANEL_BUTTON} mt-2`} aria-disabled={squad.filling === "asking"}
              onClick={() => { if (squad.filling !== "asking") squad.fill(); }}>
        {squad.filling === "asking" ? "Filling…" : "Fill the rest"}
      </button>
    </>
  );
  const waiting = (text: string) => <p className="mt-1 text-muted">{text}</p>;
  const nothing = (
    <p className="mt-1 text-muted">
      <span className="text-ink">Nothing worth changing.</span>
      {swapsKnown ? ` ${close} of the ${boxes.length} are toss-ups: a swap costs under 5 points a round.`
        : ""}
    </p>
  );
  // In the words and figures of the bar, which will move by just that. Where the gain is all after them (a bye, say)
  // those would make it look like a loss, so then it is said over every round left.
  const gain = (to: Squad, total: number) => {
    const then = figures(evaluate(squad.inputs, to, squad.setting));
    const now = squad.figures!;
    const gains = Math.round(then.points) > Math.round(now.points)
      || (board.ahead !== null && then.worth - now.worth >= 1000);
    return gains ? compare({ squad: shown!, figures: now }, { squad: to, figures: then }, board.ahead !== null).cost
      : `${signed(total)} points a round over the rest of the season`;
  };
  const outOfTime = (what: string, again: () => void) => (
    <p className="mt-1 text-muted">
      {what}{" "}
      <button type="button" className={TEXT_BUTTON} onClick={again}>Try again</button>
    </p>
  );
  const ours = () => {
    if (search === null) return waiting("Working out our best squad…");
    if (search === "checking") return waiting("Checking that no other squad is better…");
    if (search === "final") return nothing;
    if (search === "timeout") {
      return outOfTime("We ran out of time looking for a better squad, so there may be one.", squad.checkAgain);
    }
    if (search === "failed") {
      return (
        <p className="mt-1 text-muted">
          We couldn&apos;t check for a better squad.{" "}
          <button type="button" className={TEXT_BUTTON} onClick={squad.checkAgain}>Try again</button>
        </p>
      );
    }
    const total = evaluate(squad.inputs, search, squad.setting).total
      - evaluate(squad.inputs, shown!, squad.setting).total;
    return (
      <>
        <p className="mt-1 text-muted">We have since found a better squad: {gain(search, total)}.</p>
        <button type="button" className={`${PANEL_BUTTON} mt-2`} onClick={squad.showBetter}>Show it</button>
      </>
    );
  };
  const body = () => {
    if (empty.length > 0) return fill;
    if (stuck) return <p className="mt-1 text-muted">Suggestions aren&apos;t available for this squad.</p>;
    if (squad.ours) return ours();
    if (over > 0) {
      return (
        <p className="mt-1 text-muted">
          Your squad is {money(over)} over the cap. Open a player to swap in someone cheaper.
        </p>
      );
    }
    if (changes === "failed") {
      return (
        <p className="mt-1 text-muted">
          Suggestions aren&apos;t available right now.{" "}
          <button type="button" className={TEXT_BUTTON} onClick={look}>Try again</button>
        </p>
      );
    }
    if (changes === "timeout") return outOfTime(NO_TIME, look);
    if (changes === "asking" || (changes === null && auto) || !shown) return waiting("Looking for changes…");
    if (changes === null) {
      return <button type="button" className={`${PANEL_BUTTON} mt-2`} onClick={look}>Look for changes</button>;
    }
    if (changes.length === 0) {
      return nothing;
    }
    return (
      <>
        <ul className="mt-1">
          {changes.map((c) => {
            const n = c.out.length;
            return (
              <li key={n} className="flex items-start gap-3 border-t border-rule py-2 first:border-t-0">
                <div className="min-w-0 grow leading-5">
                  <p className="font-semibold">{n === 1 ? "1 change" : `${n} changes`}: {gain(c.squad, c.total)}</p>
                  <p className="text-muted"><b className="font-semibold text-ink">In:</b> {list(c.in)}</p>
                  <p className="text-muted"><b className="font-semibold text-ink">Out:</b> {list(c.out)}</p>
                </div>
                <button type="button" className={PANEL_BUTTON} onClick={() => onApply(c.squad.slots)}
                        aria-label={`Apply ${n === 1 ? "1 change" : `${n} changes`}`}>
                  Apply
                </button>
              </li>
            );
          })}
        </ul>
        {cut ? outOfTime(CUT, look) : null}
      </>
    );
  };
  const said = !byHand || changes === "asking" || changes === null ? ""
    : changes === "failed" ? "Suggestions aren't available right now." : changes === "timeout" ? NO_TIME
      : changes.length === 0 ? "Nothing worth changing."
        : `${changes.length} ${changes.length === 1 ? "suggestion" : "suggestions"} found.${cut ? ` ${CUT}` : ""}`;
  return (
    <section {...FOCUS_HOME} aria-label={empty.length > 0 ? "Fill the rest" : "Improve this squad"}
             className="border-t-[1.5px] border-rule-strong bg-surface px-4 py-3 text-sm leading-6">
      <h2 tabIndex={-1} className="cond text-xl leading-tight outline-none">
        {empty.length > 0 ? "Fill the rest" : "Improve this squad"}
      </h2>
      <p role="status" className="sr-only">{said}</p>
      {body()}
      <p className="mt-2 text-[13px] leading-5 text-muted">
        Many squads are nearly this good: the gaps between them are smaller than the error in our projections.
      </p>
    </section>
  );
}
