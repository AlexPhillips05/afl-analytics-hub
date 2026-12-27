import Link from "@/components/link";
import type { ReactNode } from "react";

import { Notice } from "@/components/notice";

const chip = "cond px-1.5 py-0.5 text-xs tracking-wider ring-[1.5px] ring-ink ring-inset";

/** The Brownlow page for a fixtured season with no projection yet: the header and season select, then a note in
 * place of the sheet. `previous` is the latest season with a count to look back on. */
export function BrownlowPreseason({ season, previous, seasonSelect }: {
  season: number;
  previous?: number;
  seasonSelect: ReactNode;
}) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="flex min-w-0 grow basis-full flex-col gap-2 lg:basis-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Brownlow · {season}</h1>
            <span className={chip}>LIVE</span>
            <span className={chip}>Pre-season</span>
          </div>
          <p className="max-w-[70ch] text-sm leading-6 text-muted">
            <Link href="/about/brownlow" className="font-semibold text-ink underline">How the count is projected</Link>
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-end sm:gap-4">{seasonSelect}</div>
      </div>
      <Notice title="No count yet">
        <p>
          The projection starts once Round 1&apos;s coaches votes are in (usually the Monday evening
          after the round), and updates after every round.
        </p>
        {previous !== undefined ? (
          <p className="mt-2">
            <Link href={`/brownlow?season=${previous}`} className="font-semibold text-ink underline">
              See how the {previous} count unfolded
            </Link>
          </p>
        ) : null}
      </Notice>
    </>
  );
}
