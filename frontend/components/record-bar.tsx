import Link from "next/link";

import { ArrowIcon } from "@/components/icons";
import type { Accuracy } from "@/lib/api";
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
 * The record beside its proof: one bar per round, fluoro to the share of tips that came in. Rounds with no scored
 * games are skipped by the API, so every bar is a real round.
 */
function RoundStrip({ rounds }: { rounds: Accuracy["rounds"] }) {
  const best = Math.max(...rounds.map((r) => r.tip_accuracy ?? 0));
  const worst = Math.min(...rounds.map((r) => r.tip_accuracy ?? 0));
  return (
    <div
      role="img"
      aria-label={`Tips correct by round, ${rounds.length} rounds: best ${percentOneDp(best)}, worst ${percentOneDp(worst)}`}
      className="flex h-7 items-end gap-[3px]"
    >
      {rounds.map((r) => (
        <span
          key={r.round_number}
          title={`${r.round_name}: ${r.tips_correct} of ${r.games}`}
          className="flex h-full w-[5px] flex-col justify-end bg-band-rule"
        >
          <span className="block bg-marker" style={{ height: `${(r.tip_accuracy ?? 0) * 100}%` }} />
        </span>
      ))}
    </div>
  );
}

/** The season record on the ink band. Pass only an accuracy with games > 0 (see lib/home.ts firstWithGames). */
export function RecordBar({ accuracy }: { accuracy: Accuracy }) {
  const { season, source, games, tips_correct, tip_accuracy, bits_per_game, mae, rounds } = accuracy;
  const label = `${season} season · ${source === "backtest" ? "backtest" : "live tips"}`;
  return (
    <section aria-labelledby="record-heading" className="on-band bg-band text-band-ink">
      <div className="mx-auto flex w-full max-w-[90rem] flex-wrap items-center gap-x-8 gap-y-3 border-t border-band-rule px-4 py-3 sm:px-8 lg:px-12">
        <h2 id="record-heading" className="cond text-sm tracking-wide text-band-muted">
          {label}
        </h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:flex sm:gap-x-7">
          <Stat value={`${tips_correct}/${games}`} label="tips" />
          <Stat value={percentOneDp(tip_accuracy ?? 0)} label="correct" />
          <Stat value={(mae ?? 0).toFixed(1)} label="MAE, pts" />
          <Stat value={(bits_per_game ?? 0).toFixed(3)} label="bits per game" />
        </dl>
        {rounds.length > 1 ? <RoundStrip rounds={rounds} /> : null}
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
