"use client";

import { useRouter } from "next/navigation";

import { Select } from "@/components/round-picker";

/** Season for a page that takes ?season= (the ladder by default), held in the URL so any season can be linked.
 * `backtest` lists seasons shown from backtest data, labelled "(backtest)" as in the tips page's picker. `query` ("&measure=top4") is kept on the new URL. */
export function SeasonSelect({ seasons, season, path = "/ladder", backtest = [], query = "" }: {
  seasons: number[]; season: number; path?: string; backtest?: number[]; query?: string;
}) {
  const router = useRouter();
  return (
    <div className={`w-full ${backtest.length > 0 ? "sm:w-[11.5rem]" : "sm:w-[9.5rem]"}`}>
      <Select label="Season" value={season} onChange={(v) => router.push(`${path}?season=${v}${query}`)}>
        {seasons.map((s) => (
          <option key={s} value={s}>
            {backtest.includes(s) ? `${s} (backtest)` : s}
          </option>
        ))}
      </Select>
    </div>
  );
}
