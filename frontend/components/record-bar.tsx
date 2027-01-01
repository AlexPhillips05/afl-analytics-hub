import type { CSSProperties } from "react";

import { DisagreedStrip } from "@/components/disagreed-strip";
import { RecordTail } from "@/components/record-market";
import type { Accuracy, Metrics, RoundInfo } from "@/lib/api";
import { percentOneDp } from "@/lib/format";

function Stat({ value, label, className = "flex" }: { value: string; label: React.ReactNode; className?: string }) {
  return (
    <div className={`${className} items-baseline gap-1.5`}>
      <dd className="cond order-first text-xl leading-none text-band-ink sm:text-2xl lg:text-xl xl:text-2xl">{value}</dd>
      <dt className="text-xs whitespace-nowrap text-band-muted">{label}</dt>
    </div>
  );
}

/**
 * The record beside its proof: a slot for every round of the season (`schedule`, in order), fluoro to the share of
 * tips that came in for each round played so far; rounds still to come are fainter empty slots, so the strip shows
 * where the season is up to. Without a schedule, only the scored rounds are drawn. The fills grow up on arrival,
 * round by round; the home page keys the record bar by season so this replays when the season changes.
 */
function RoundStrip({ scored, schedule }: { scored: Accuracy["rounds"]; schedule: RoundInfo[] }) {
  const byRound = new Map(scored.map((r) => [r.round_number, r]));
  const slots = schedule.length ? schedule : scored;
  const shares = scored.map((r) => r.tip_accuracy ?? 0);
  const summary = scored.length
    ? `; best ${percentOneDp(Math.max(...shares))}, worst ${percentOneDp(Math.min(...shares))}`
    : "";
  return (
    <div className="flex items-end gap-1.5">
      <div
        role="img"
        aria-label={`Tips correct by round: ${scored.length} of ${slots.length} rounds played${summary}`}
        className="flex h-7 items-end gap-[3px] lg:gap-[2px] xl:gap-[3px]"
      >
        {slots.map((slot, i) => {
          const r = byRound.get(slot.round_number);
          return (
            <span
              key={slot.round_number}
              title={r ? `${r.round_name}: ${r.tips_correct} of ${r.games}` : `${slot.round_name}: to come`}
              className={`flex h-full w-[5px] flex-col justify-end lg:w-1 xl:w-[5px] ${r ? "bg-band-track" : "bg-band-slot"}`}
            >
              {r ? (
                <span
                  className="bar-in block bg-marker"
                  style={{ height: `${(r.tip_accuracy ?? 0) * 100}%`, "--i": i } as CSSProperties}
                />
              ) : null}
            </span>
          );
        })}
      </div>
      {/* Lifted 2px so it sits on the same baseline as the stat labels beside it. */}
      {/* Breaks as "Correct / by round" when the line is short (1024-1439px), one line otherwise. */}
      <span aria-hidden="true" className="pb-[2px] text-xs leading-4 text-band-muted">
        Correct <span className="whitespace-nowrap">by round</span>
      </span>
    </div>
  );
}

/** The five figures of a record, ours or the bookmakers', in the same order so the two rows line up. */
function Figures({ m }: { m: Metrics }) {
  return (
    <dl className="grid grid-cols-[repeat(3,auto)] gap-x-4 gap-y-2 max-[359px]:gap-x-2.5 sm:flex sm:flex-wrap sm:gap-x-7 lg:col-span-4 lg:grid lg:grid-cols-subgrid lg:gap-x-[normal] wide:col-span-5">
      <Stat value={`${m.tips_correct}/${m.games}`} label="Tips" />
      <Stat value={percentOneDp(m.tip_accuracy ?? 0)} label="Correct" />
      <Stat value={m.mae !== null ? m.mae.toFixed(2) : "–"} label={<>MAE<span className="hidden sm:inline lg:hidden xl:inline"> (pts)</span></>} />
      <Stat value={((m.bits_per_game ?? 0) * m.games).toFixed(2)} label="Total bits" />
      {/* Bits per game: phones (the second row of their 3-column grid, across two columns), 768-1023px and from 1440px. 640-767px drops it (five
          figures don't fit one line) and so does 1024-1439px (the room goes to the How we measure / Bookmakers stack). */}
      <Stat value={(m.bits_per_game ?? 0).toFixed(3)} label="Bits per game" className="col-span-2 flex sm:hidden md:flex lg:col-span-1 lg:hidden wide:flex" />
    </dl>
  );
}

/**
 * The season record on the ink band. Pass only an accuracy with games > 0 (see lib/home.ts firstWithGames), and the
 * season's full list of rounds as `schedule` so the round strip can show the rounds still to come.
 *
 * Our record and its round strip; then "How we measure" and the bookmakers' record (when there is one: a button that
 * shows it, hidden by default). From 1024px the bar is one grid: heading, the figures (four to 1439px, five from 1440px),
 * the strip, and How we measure over the Bookmakers button in the last column; opened, the bookmakers' figures form a
 * second row in our columns, with the games where the tips differed under our strip (record-market.tsx). 1024-1279px sets the figures, gaps and strip a little smaller so the
 * first line fits. Phones and tablets: the button and link on a line of their own.
 */
export function RecordBar({ accuracy, schedule = [] }: { accuracy: Accuracy; schedule?: RoundInfo[] }) {
  const { season, source, rounds, market, disagreed } = accuracy;
  const heading = "cond text-sm tracking-wide text-band-muted";
  return (
    <section aria-labelledby="record-heading" className="on-band bg-band text-band-ink">
      <div className="mx-auto flex w-full max-w-[90rem] flex-wrap items-center gap-x-8 gap-y-3 border-t border-band-rule px-4 py-3 sm:px-8 lg:grid lg:grid-cols-[auto_repeat(4,auto)_minmax(0,1fr)_auto] lg:gap-x-4 wide:grid-cols-[auto_repeat(5,auto)_minmax(0,1fr)_auto] lg:px-12 xl:gap-x-7 lg:grid-rows-[auto_0fr] lg:gap-y-0 lg:transition-[grid-template-rows,row-gap] lg:duration-300 lg:ease-out-quart motion-reduce:transition-none lg:has-[[data-bookmakers-open]]:grid-rows-[auto_1fr] lg:has-[[data-bookmakers-open]]:gap-y-3">
        <h2 id="record-heading" className={heading}>
          {season} season ·{" "}
          {/* Two lines between 1024 and 1279px, to leave the first line room for the strip. */}
          <span className="lg:block xl:inline">{source === "backtest" ? "Backtest" : "Live tips"}</span>
        </h2>
        <Figures m={accuracy} />
        {rounds.length || schedule.length ? <RoundStrip scored={rounds} schedule={schedule} /> : <span className="hidden lg:block" />}
        {/* How we measure and the bookmakers' record (hidden until its button is pressed): a line of their own on phones
            and tablets, stacked in the last column from 1024px (record-market.tsx). */}
        <RecordTail figures={market ? <Figures m={market} /> : null}
                    strip={disagreed?.games ? <DisagreedStrip total={disagreed} scored={rounds} schedule={schedule} /> : null} />
      </div>
    </section>
  );
}
