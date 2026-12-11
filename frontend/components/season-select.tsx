"use client";

import { useRouter } from "next/navigation";

import { Select } from "@/components/round-picker";

/** Season for a page that takes ?season= (the ladder by default), held in the URL so any season can be linked. */
export function SeasonSelect({ seasons, season, path = "/ladder" }: {
  seasons: number[]; season: number; path?: string;
}) {
  const router = useRouter();
  return (
    <div className="w-full sm:w-[9.5rem]">
      <Select label="Season" value={season} onChange={(v) => router.push(`${path}?season=${v}`)}>
        {seasons.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </Select>
    </div>
  );
}
