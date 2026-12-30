"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { ChevronIcon } from "@/components/icons";
import type { RoundInfo, SeasonInfo } from "@/lib/api";

/**
 * A labelled native select. A choice made before this part of the page has started up (a slow phone) shows in the
 * select but reaches no handler, so it is picked up on mount. `autoComplete="off"` keeps a browser from restoring an
 * old choice on refresh, which would look the same.
 */
export function Select({ label, value, onChange, children }: {
  label: string;
  value: number | string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  const box = useRef<HTMLSelectElement>(null);
  const early = useRef({ value, onChange });
  useEffect(() => {
    const chosen = box.current?.value;
    if (chosen && chosen !== String(early.current.value)) early.current.onChange(chosen);
  }, []);
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-muted">
      {label}
      <span className="relative">
        <select
          ref={box}
          autoComplete="off"
          className="h-10 w-full min-w-0 appearance-none border-[1.5px] border-rule-strong bg-surface pr-9 pl-3 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-ground"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {children}
        </select>
        <ChevronIcon className="pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2 text-ink" />
      </span>
    </label>
  );
}

/**
 * Season and round, as native selects (the phone's own picker on mobile). Choosing one updates the URL, so any
 * round can be linked: /?season=2026&round=29.
 */
export function RoundPicker({
  seasons,
  rounds,
  season,
  round,
}: {
  seasons: SeasonInfo[];
  rounds: RoundInfo[];
  season: number;
  round: number;
}) {
  const router = useRouter();
  return (
    <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-[9.5rem_15rem]">
      <Select label="Season" value={season} onChange={(v) => router.push(`/?season=${v}`)}>
        {seasons.map((s) => (
          <option key={s.season} value={s.season}>
            {s.sources.includes("live") ? s.season : `${s.season} (backtest)`}
          </option>
        ))}
      </Select>
      <Select label="Round" value={round} onChange={(v) => router.push(`/?season=${season}&round=${v}`)}>
        {rounds.map((r) => (
          <option key={r.round_number} value={r.round_number}>
            {r.round_name}
          </option>
        ))}
      </Select>
    </div>
  );
}
