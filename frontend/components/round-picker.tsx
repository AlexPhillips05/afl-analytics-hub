"use client";

import { useRouter } from "next/navigation";

import { ChevronIcon } from "@/components/icons";
import type { RoundInfo, SeasonInfo } from "@/lib/api";

function Select({ label, value, onChange, children }: {
  label: string;
  value: number;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-muted">
      {label}
      <span className="relative">
        <select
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
    <div className="grid w-full grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2 sm:w-auto sm:grid-cols-[9.5rem_15rem]">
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
