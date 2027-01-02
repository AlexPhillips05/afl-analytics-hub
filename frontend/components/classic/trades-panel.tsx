import { useState } from "react";

import { PANEL_BUTTON, TEXT_BUTTON } from "@/components/classic/buttons";
import { FillRest } from "@/components/classic/improve-panel";
import type { SquadControl } from "@/components/classic/use-squad";
import type { TradesFound } from "@/components/classic/use-trades";
import { ClubChip } from "@/components/club-swatch";
import { ArrowIcon, MinusIcon, PlusIcon } from "@/components/icons";
import type { ClassicSquadBoard } from "@/lib/api";
import { money } from "@/lib/classic";
import { whyIn, whyOut } from "@/lib/classic-squad/reasons";
import { evaluate } from "@/lib/classic-squad/evaluate";
import { figures, gainText, movesText } from "@/lib/classic-squad/report";
import { WORTH } from "@/lib/classic-squad/swaps";
import { TRADES_MAX } from "@/lib/classic-squad/team";
import type { Trade, TradeSet } from "@/lib/classic-squad/trades";
import type { Squad } from "@/lib/classic-squad/types";
import { team } from "@/lib/teams";

const NO_TIME = "We ran out of time looking for trades, so there may be some worth making.";
const CUT = "We ran out of time before looking at every trade, so there may be better ones.";
const NO_FIX = "No trade that puts it right adds points. Open a player to swap in someone cheaper.";
/** Money as it reads in a sentence: under $500 it would print as $0k. */
const some = (n: number) => (n >= 500 ? money(n) : "nothing");
const count = (n: number) => `${n} ${n === 1 ? "trade" : "trades"}`;
const ALL: Record<number, string> = { 1: "Make the trade", 2: "Make both trades", 3: "Make all three" };
const WITH: Record<number, string> = { 1: "With one trade", 2: "With two trades" };

/** Trades left and the money, then what to do with them: the best trades with a reason each way, the best with one
 * fewer, a few others, or to hold. In place of "Improve this squad" for the visitor's own team. */
export function TradesPanel({ board, squad, names, trading, auto, onApply, onEdit }: {
  board: ClassicSquadBoard; squad: SquadControl; names: Map<string, string>; trading: TradesFound; auto: boolean;
  onApply: (slots: Squad["slots"]) => void; onEdit: () => void;
}) {
  const { act, empty, inputs, setting, shown, state } = squad;
  const { found, look, notHim, cut, byHand } = trading;
  /** The trades left as last set with the buttons, to be read out; a trade is announced by the status line. */
  const [stepped, setStepped] = useState<number | null>(null);
  if (!squad.trades || !shown) return null;
  const { made, left, bank } = squad.trades;
  const title = `Trades for Round ${board.rounds[0]}`;
  const byId = new Map(board.players.map((p) => [p.player_id, p]));
  const list = (ids: string[]) => ids.map((id) => names.get(id)).join(", ");
  const pair = (t: Trade) => `${names.get(t.out)} for ${names.get(t.in)}`;
  const note = (text: string) => <p className="mt-1 text-muted">{text}</p>;
  const tryAgain = (text: string) => (
    <p className="mt-1 text-muted">
      {text}{" "}
      <button type="button" className={TEXT_BUTTON} onClick={look}>Try again</button>
    </p>
  );
  const adds = (set: TradeSet) => {
    // With the bank in what the squad is worth, or spending it would read as a gain.
    const [now, then] = [[squad.figures!, bank] as const,
      [figures(evaluate(inputs, set.squad, setting, undefined, state.captains)), set.bank] as const]
      .map(([f, left]) => ({ ...f, worth: f.worth + left }));
    const gain = gainText({ squad: shown, figures: now }, { squad: set.squad, figures: then }, set.total,
      board.ahead !== null);
    return `${gain}, ${some(set.bank)} left in the bank`;
  };
  /** In AFL Fantasy the trade doesn't fit until he has been moved. */
  const moves = (slots: Squad["slots"], className = "") => {
    const text = movesText(shown.slots, slots, names);
    return text === null ? null : <p className={`text-[13px] leading-5 text-muted ${className}`}>{text}</p>;
  };
  // Made already: what to copy into AFL Fantasy, or to trade back.
  const start = state.team!.slots;
  const went = Object.keys(start).filter((id) => !(id in shown.slots)).map((id) => names.get(id) ?? state.names[id]);
  const came = Object.keys(shown.slots).filter((id) => !(id in start));

  // Not `disabled` at the ends: the button just pressed would lose the keyboard's place.
  const step = (by: 1 | -1, name: string) => {
    // From over the limit, one press up is back to none left.
    const to = by > 0 ? Math.max(0, left + 1) : left - 1;
    const can = to >= 0 && to <= TRADES_MAX;
    return (
      <button type="button" aria-label={name} title={name} aria-disabled={!can}
              className={`${PANEL_BUTTON} w-10 px-0! xl:w-8`}
              onClick={() => { 
                if (!can) return;
                setStepped(to);
                act({ type: "tradesLeft", left: to });
              }}>
        {by > 0 ? <PlusIcon /> : <MinusIcon />}
      </button>
    );
  };
  const who = (id: string, slots: Squad["slots"], why: string, next: boolean) => {
    const club = team(byId.get(id)!.team);
    return (
      <div className="flex items-start gap-2">
        <span className="flex h-5 w-4 shrink-0 items-center">{next ? <ArrowIcon className="size-4" /> : null}</span>
        <span className="flex h-5 shrink-0 items-center"><ClubChip club={club} title={club.name} /></span>
        <div className="min-w-0 grow leading-5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold">
              {names.get(id)}{" "}
              <span className="text-[13px] font-normal text-muted">{slots[id] === "UTIL" ? "Utility" : slots[id]}</span>
            </p>
            {next ? (
              <button type="button" className={`${TEXT_BUTTON} shrink-0 text-[13px] leading-5`}
                      aria-label={`Not him: ${names.get(id)}`} onClick={() => notHim(id)}>
                Not him
              </button>
            ) : null}
          </div>
          <p className="text-[13px] text-muted">{why}</p>
        </div>
      </div>
    );
  };
  const best = (set: TradeSet) => (
    <>
      <h3 className="mt-3 font-semibold">Best trades</h3>
      <ul>
        {set.trades.map((t) => (
          <li key={t.out} className="border-t border-rule py-2">
            <div role="group" aria-label={`Trade ${pair(t)}`} className="flex flex-col gap-1.5">
              {who(t.out, shown.slots, whyOut(board, inputs, shown.slots, t.out), false)}
              {who(t.in, set.squad.slots, whyIn(board, inputs, t.in, t.out), true)}
              {set.trades.length > 1 && t.alone ? moves(t.alone.slots, "ml-6") : null}
              {set.trades.length === 1 ? null : t.alone ? (
                <button type="button" className={`${PANEL_BUTTON} ml-6 self-start`}
                        aria-label={`Make this trade: ${pair(t)}`} onClick={() => onApply(t.alone!.slots)}>
                  Make this trade
                </button>
              ) : (
                <p className="ml-6 text-[13px] leading-5 text-muted">
                  Only with the other {set.trades.length === 2 ? "trade" : "trades"}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div className="border-t border-rule pt-2">
        <p className="leading-5 font-semibold">{adds(set)}</p>
        {moves(set.squad.slots, "mt-1")}
        {set.total < WORTH && bank >= 0 ? note("Small gain: holding is fine.") : null}
        <button type="button" className={`${PANEL_BUTTON} mt-2`} onClick={() => onApply(set.squad.slots)}>
          {ALL[set.trades.length] ?? `Make all ${set.trades.length}`}
        </button>
      </div>
    </>
  );
  const other = (set: TradeSet, heading: string | null) => {
    const [out, came] = [list(set.trades.map((t) => t.out)), list(set.trades.map((t) => t.in))];
    return (
      <li key={set.trades.map((t) => `${t.out} ${t.in}`).join()}
          className="flex items-start gap-3 border-t border-rule py-2">
        <div className="min-w-0 grow leading-5">
          {heading ? <p className="font-semibold">{heading}</p> : null}
          <p className="text-muted"><b className="font-semibold text-ink">Out:</b> {out}</p>
          <p className="text-muted"><b className="font-semibold text-ink">In:</b> {came}</p>
          <p>{adds(set)}</p>
          {moves(set.squad.slots)}
        </div>
        <button type="button" className={PANEL_BUTTON} aria-label={`Make: ${set.trades.map(pair).join(", ")}`}
                onClick={() => onApply(set.squad.slots)}>
          Make
        </button>
      </li>
    );
  };
  const over = bank < 0 ? (
    <p className="mt-1 font-semibold">{money(-bank)} over: trade somebody back or for less.</p>
  ) : null;
  const body = () => {
    if (empty.length > 0) return <FillRest squad={squad} />;
    if (left < 0) return note("That is more than the round allows. Undo one, or trade somebody back.");
    if (left === 0) return note("No trades left this round.");
    if (found === "failed") return tryAgain("Suggestions aren't available right now.");
    if (found === "timeout") return tryAgain(NO_TIME);
    if (found === "asking" || (found === null && auto)) {
      return note("Looking for trades… This can take a few seconds, longer on a phone.");
    }
    if (found === null) {
      return <button type="button" className={`${PANEL_BUTTON} mt-2`} onClick={look}>Look for trades</button>;
    }
    if (!found.best) {
      return (
        <>
          {over ? note(NO_FIX) : (
            <p className="mt-1 text-muted">
              <b className="font-semibold text-ink">Hold.</b>{" "}
              No trade adds anything this round. Unused trades don&apos;t carry over.
            </p>
          )}
          {cut ? tryAgain(CUT) : null}
        </>
      );
    }
    const { fewer, others } = found;
    return (
      <>
        {best(found.best)}
        {fewer || others.length > 0 ? (
          <>
            <h3 className="mt-4 font-semibold">Or</h3>
            <ul>
              {fewer ? other(fewer, WITH[fewer.trades.length] ?? `With ${count(fewer.trades.length)}`) : null}
              {others.map((s) => other(s, null))}
            </ul>
          </>
        ) : null}
        {cut ? tryAgain(CUT) : null}
      </>
    );
  };
  const suggested = empty.length === 0 && left > 0 && found !== null && typeof found === "object" && found.best !== null;
  const said = !byHand || found === "asking" || found === null ? ""
    : found === "failed" ? "Suggestions aren't available right now." : found === "timeout" ? NO_TIME
      : !found.best ? (bank < 0 ? NO_FIX : "No trade adds anything.")
        : `${count(found.best.trades.length)} suggested.${cut ? ` ${CUT}` : ""}`;
  return (
    <section id="classic-team" aria-label={title}
             className="scroll-mt-24 border-t-[1.5px] border-rule-strong bg-surface px-4 py-3 text-sm leading-6">
      <h2 tabIndex={-1} className="cond text-xl leading-tight outline-none">{title}</h2>
      <div className="mt-2 flex items-center gap-2">
        {step(-1, "One fewer")}
        <p className="min-w-[5.5rem] text-center font-semibold">
          {left < 0 ? `${count(made)}, ${made + left} allowed` : `${count(left)} left`}
        </p>
        {step(1, "One more trade left")}
        <span role="status" className="sr-only">{stepped === left ? `${count(left)} left` : ""}</span>
      </div>
      <p className="mt-1">
        {bank < 0 ? null : (
          <>
            {bank >= 500 ? money(bank) : "Nothing"} in the bank{" "}
            <span aria-hidden="true" className="text-muted">·</span>{" "}
          </>
        )}
        <button type="button" className={TEXT_BUTTON} onClick={onEdit}>Edit my team</button>
      </p>
      {came.length > 0 ? (
        <div className="mt-1 leading-5">
          <h3 className="font-semibold">Made this round</h3>
          <p className="text-muted"><b className="font-semibold text-ink">Out:</b> {went.join(", ")}</p>
          <p className="text-muted"><b className="font-semibold text-ink">In:</b> {list(came)}</p>
        </div>
      ) : null}
      <p role="status" className="sr-only">{said}</p>
      {over}
      {suggested && board.old ? note("Prices haven't updated since the last round, so these may change.") : null}
      {suggested && board.ahead === null ? note("Our price figures are off for now, so these count points alone.") : null}
      {body()}
      {suggested ? (
        <p className="mt-2 text-[13px] leading-5 text-muted">
          Many trades are nearly this good: the gaps between them are smaller than the error in our projections.
        </p>
      ) : null}
    </section>
  );
}

/** Beside our squad from Round 2, which has no trades: what they need, or the way back to the team kept. */
export function NeedsTeam({ squad }: { squad: SquadControl }) {
  const kept = squad.state.aside !== null;
  return (
    <section aria-label="Trades"
             className="border-t-[1.5px] border-rule-strong bg-surface px-4 py-3 text-sm leading-6">
      <h2 tabIndex={-1} className="cond text-xl leading-tight outline-none">Trades</h2>
      <p className="mt-1 text-muted">
        {kept ? "Trades need your own team. Yours is kept as you left it."
          : "Trades need your own team. Start from ours and change it to match, or start empty."}
      </p>
      <button type="button" className={`${PANEL_BUTTON} mt-2`} disabled={!kept && !squad.shown}
              onClick={() => squad.act({ type: kept ? "myTeam" : "takeOurs" })}>
        {kept ? "Back to my team" : "Start from ours"}
      </button>
    </section>
  );
}
