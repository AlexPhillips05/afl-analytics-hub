import { useId, useState } from "react";

import { PANEL_BUTTON } from "@/components/classic/buttons";
import type { SquadControl } from "@/components/classic/use-squad";
import type { ClassicSquadBoard } from "@/lib/api";
import { money } from "@/lib/classic";
import { placesIn } from "@/lib/classic-squad/team";

const WRONG = "Money left is a number of thousands, like 85.";

/** From Round 2, the visitor's squad until he says it is the one he has in the game: who is in it, then the money he
 * has left. Nothing counts as a trade before that. */
export function TeamSetup({ board, squad }: { board: ClassicSquadBoard; squad: SquadControl }) {
  const { act, empty, state } = squad;
  // Blank where we don't know it: a 0 would look like his.
  const [text, setText] = useState(() => (state.bank >= 500 ? String(Math.round(state.bank / 1000)) : ""));
  const [wrong, setWrong] = useState(false);
  const id = useId();
  // More than the whole starting cap is dollars typed for thousands.
  const read = (typed: string) => {
    const bank = /^\d+$/.test(typed.trim()) ? Number(typed) * 1000 : NaN;
    return bank <= board.rules.cap ? bank : null;
  };
  const bank = read(text);
  return (
    <section id="classic-team" aria-label="Your team"
             className="scroll-mt-24 border-t-[1.5px] border-rule-strong bg-surface px-4 py-3 text-sm leading-6">
      <h2 tabIndex={-1} className="cond text-xl leading-tight outline-none">Your team</h2>
      {empty.length > 0 ? (
        <p className="mt-1 text-muted">
          Fill in your {placesIn(board.rules)} first. Prices have moved since Round 1, so the starting cap doesn&apos;t
          apply here.
        </p>
      ) : (
        <form noValidate onSubmit={(e) => {
          e.preventDefault();
          if (bank === null) setWrong(true);
          else act({ type: "setTeam", bank });
        }}>
          <p className="mt-1 text-muted">
            Is this your team going into Round {board.rounds[0]}? Enter the money you have left, then we can suggest
            trades.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label htmlFor={id}>Money left <span className="text-muted">($000)</span></label>
            <input id={id} type="text" inputMode="numeric" autoComplete="off" value={text}
                   aria-invalid={wrong} aria-describedby={`${id}-help`} onFocus={(e) => e.target.select()}
                   onChange={(e) => {
                     setText(e.target.value);
                     if (read(e.target.value) !== null) setWrong(false);
                   }}
                   className={`h-10 w-[4.25rem] border-[1.5px] bg-surface px-2 text-sm font-semibold text-ink
                     tabular-nums transition-colors duration-150 hover:bg-ground focus-visible:outline-2
                     focus-visible:outline-offset-2 focus-visible:outline-focus pointer-coarse:text-base xl:h-8
                     xl:pointer-coarse:h-10 ${wrong ? "border-down" : "border-rule-strong"}`} />
            <button type="submit" className={PANEL_BUTTON}>Set as my team</button>
          </div>
          <p id={`${id}-help`} className="mt-1.5 min-h-5 text-[13px] leading-5 text-muted">
            {wrong ? <span role="alert" className="font-semibold text-down">{WRONG}</span>
              : bank === null ? "In thousands of dollars." : `That is ${money(bank)}.`}
          </p>
        </form>
      )}
    </section>
  );
}
