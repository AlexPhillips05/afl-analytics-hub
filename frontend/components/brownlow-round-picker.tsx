"use client";

import Link from "@/components/link";
import { useRouter } from "next/navigation";

import { Select } from "@/components/round-picker";
import { roundMark, roundName, sheetHref, type SheetSort } from "@/lib/brownlow";

const afterName = (round: number) => (round === 0 ? "After the Opening Round" : `After round ${round}`);
const asOfHref = (season: number, round: number, sort?: SheetSort, limit?: number) =>
  sheetHref({ season, round, sort, limit });

/**
 * One round's button in the sheet's header row (wide screens): a link that re-draws the sheet as it stood after that
 * round. The chosen round is inked; a round with no stored projection is a disabled button.
 */
export function RoundButton({ season, round, chosen, enabled, sort, limit }: {
  season: number; round: number; chosen: boolean; enabled: boolean; sort?: SheetSort; limit?: number;
}) {
  const box = "cond -mr-px flex h-6 w-[27px] items-center justify-center border text-xs leading-none";
  if (!enabled) {
    return (
      <button type="button" disabled aria-label={afterName(round)}
              className={`${box} cursor-not-allowed border-rule bg-ground text-muted/60`}>
        {roundMark(round)}
      </button>
    );
  }
  return (
    <Link
      href={asOfHref(season, round, sort, limit)}
      aria-label={afterName(round)}
      aria-current={chosen ? "true" : undefined}
      scroll={false}
      className={`${box} relative transition-colors duration-150 focus-visible:z-[3] ${
        chosen
          ? "z-[1] border-rule-strong bg-ink text-ground"
          : "border-rule bg-surface text-ink hover:z-[1] hover:border-rule-strong hover:bg-ground"
      }`}
    >
      {roundMark(round)}
    </Link>
  );
}

/** The round as a native select (phones and narrow screens, where the header buttons give way). */
export function RoundSelect({ season, round, rounds, sort, limit }: {
  season: number; round: number; rounds: number[]; sort?: SheetSort; limit?: number;
}) {
  const router = useRouter();
  return (
    <div className="w-full sm:w-[11rem]">
      <Select
        label="After round"
        value={round}
        onChange={(v) => router.push(asOfHref(season, Number(v), sort, limit), { scroll: false })}
      >
        {rounds.map((r) => (
          <option key={r} value={r}>
            {roundName(r)}
          </option>
        ))}
      </Select>
    </div>
  );
}
