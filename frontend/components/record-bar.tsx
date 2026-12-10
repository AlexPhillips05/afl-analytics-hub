import type { CSSProperties } from "react";
import Link from "next/link";

import { ArrowIcon } from "@/components/icons";
import type { Accuracy, RoundInfo } from "@/lib/api";
import { percentOneDp } from "@/lib/format";

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dd className="cond order-first text-2xl leading-none text-band-ink">{value}</dd>
      <dt className="text-xs text-band-muted">{label}</dt>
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
        className="flex h-7 items-end gap-[3px]"
      >
        {slots.map((slot, i) => {
          const r = byRound.get(slot.round_number);
          return (
            <span
              key={slot.round_number}
              title={r ? `${r.round_name}: ${r.tips_correct} of ${r.games}` : `${slot.round_name}: to come`}
              className={`flex h-full w-[5px] flex-col justify-end ${r ? "bg-band-track" : "bg-band-slot"}`}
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
      <span aria-hidden="true" className="pb-[2px] text-xs text-band-muted">
        Correct by round
      </span>
    </div>
  );
}

/**
 * The season record on the ink band. Pass only an accuracy with games > 0 (see lib/home.ts firstWithGames), and the
 * season's full list of rounds as `schedule` so the round strip can show the rounds still to come.
 */
export function RecordBar({ accuracy, schedule = [] }: { accuracy: Accuracy; schedule?: RoundInfo[] }) {
  const { season, source, games, tips_correct, tip_accuracy, bits_per_game, mae, rounds } = accuracy;
  const label = `${season} season · ${source === "backtest" ? "backtest" : "live tips"}`;
  return (
    <section aria-labelledby="record-heading" className="on-band bg-band text-band-ink">
      <div className="mx-auto flex w-full max-w-[90rem] flex-wrap items-center gap-x-8 gap-y-3 border-t border-band-rule px-4 py-3 sm:px-8 lg:px-12">
        <h2 id="record-heading" className="cond text-sm tracking-wide text-band-muted">
          {label}
        </h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:flex sm:gap-x-7">
          <Stat value={`${tips_correct}/${games}`} label="Tips" />
          <Stat value={percentOneDp(tip_accuracy ?? 0)} label="Correct" />
          <Stat value={(mae ?? 0).toFixed(1)} label="MAE (pts)" />
          <Stat value={((bits_per_game ?? 0) * games).toFixed(1)} label="Total bits" />
          <Stat value={(bits_per_game ?? 0).toFixed(3)} label="Bits per game" />
        </dl>
        {rounds.length || schedule.length ? <RoundStrip scored={rounds} schedule={schedule} /> : null}
        <Link
          href="/about#how-we-measure"
          className="flex items-center gap-1.5 text-sm font-semibold text-band-ink underline-offset-4 hover:underline lg:ml-auto"
        >
          How we measure
          <ArrowIcon className="size-3.5" />
        </Link>
      </div>
    </section>
  );
}
