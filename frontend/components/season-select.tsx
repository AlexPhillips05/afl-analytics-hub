"use client";

import { useRouter } from "next/navigation";

import { Select } from "@/components/round-picker";

/** Season for the ladder page, held in the URL (/ladder?season=2025) so any season can be linked. */
export function SeasonSelect({ seasons, season }: { seasons: number[]; season: number }) {
  const router = useRouter();
  return (
    <div className="w-full sm:w-[9.5rem]">
      <Select label="Season" value={season} onChange={(v) => router.push(`/ladder?season=${v}`)}>
        {seasons.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </Select>
    </div>
  );
}
