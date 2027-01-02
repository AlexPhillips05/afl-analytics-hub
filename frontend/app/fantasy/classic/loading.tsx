"use client";                                            // the controls under the blocks have handlers

import { GroundGrid } from "@/components/classic/ground";
import { ShowControls } from "@/components/classic/show-controls";
import { SquadKey } from "@/components/classic/squad-key";
import { SHOW } from "@/lib/classic-squad/show";
import type { Line } from "@/lib/classic-squad/types";

/** A block the size of a player's box, which has three heights by its width. */
const Block = ({ n }: { n: number }) => (
  <div className="@container w-(--w) shrink-0">
    <div className="breathe h-20 bg-rule @min-[112px]:h-[91px] @min-[152px]:h-[75px]"
         style={{ animationDelay: `${(n % 7) * 60}ms` }} />
  </div>
);
const blocks = (n: number, from: number) => Array.from({ length: n }, (_, i) => <Block key={i} n={from + i} />);

/** Each line's rows on the ground, and its interchange: the 30 places. */
const LINES: { line: Line; across: number[]; bench: number }[] = [
  { line: "DEF", across: [3, 3], bench: 2 }, { line: "MID", across: [4, 4], bench: 2 },
  { line: "RUC", across: [2], bench: 1 }, { line: "FWD", across: [3, 3], bench: 2 },
];

/** The page's own grid with blocks for what isn't here yet, each in its real size, so nothing moves when it arrives. */
export default function Loading() {
  return (
    <main aria-busy="true" aria-label="Loading the Classic squad…"
          className="mx-auto flex w-full max-w-[90rem] flex-col gap-3 px-4 pt-4 pb-16 sm:px-8 lg:px-12">
      {/* The title, its line, the bar and the status line. */}
      <div className="h-[5.5rem] max-[359px]:h-27 sm:h-17 lg:h-10"><div className="breathe h-10 w-64 bg-rule" /></div>
      <div className="breathe h-[186px] border-y border-rule max-[383px]:h-[234px] max-[359px]:h-[267px] sm:h-[180px]
        lg:h-[132px] xl:h-[75px]" />
      <div className="h-15 max-md:-mt-2 max-md:mb-2 min-[375px]:h-10 xl:h-5" />
      <div className="grid gap-x-6 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem] wide:grid-cols-[minmax(0,1fr)_23.25rem]
        wide:gap-x-7">
        <div className="min-w-0">
          <div className="mb-7 flex flex-col gap-2.5 md:mb-3">
            {/* The round, then the two controls: beside it where they fit, under it where they don't. */}
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <div className="breathe h-10 w-64 bg-rule xl:h-8" />
              <div className="invisible max-sm:w-full">
                <ShowControls show={SHOW} round={undefined} seasonScores={false} lastChanges={false} lastSeason={null} priced stats
                              onShow={() => {}} />
              </div>
            </div>
            {/* The key itself, out of sight: it wraps to a different height at each width. */}
            <div className="invisible"><SquadKey round={undefined} price="next" /></div>
          </div>
          <GroundGrid
            lines={LINES.map(({ line, across, bench }, l) => ({
              line, field: across.map((n, r) => blocks(n, l + r)), bench: blocks(bench, l + 4),
            }))}
            utility={<Block n={0} />}
          />
        </div>
        <div className="breathe hidden h-96 self-start border-t-[3px] border-rule-strong bg-surface xl:block" />
      </div>
    </main>
  );
}
