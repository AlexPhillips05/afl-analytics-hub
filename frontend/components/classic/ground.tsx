import type { ReactNode } from "react";

import { LINE_NAMES } from "@/components/classic/labels";
import { EmptyBox, PlayerBox } from "@/components/classic/player-box";
import type { Show } from "@/lib/classic-squad/show";
import type { Line, Slot } from "@/lib/classic-squad/types";
import type { Box, SquadView } from "@/lib/classic-squad/view";

// A 165 x 135 m ground in metres, goals at the top and bottom.
const LONG = 165;
const WIDE = 135;
const MID = WIDE / 2;
/** Each post's place across the ground and height drawn: 6.4 m apart, the behind posts shorter. */
const POSTS = [[MID - 9.6, 3.5], [MID - 3.2, 6], [MID + 3.2, 6], [MID + 9.6, 3.5]];
/** The ends of a 50 m arc on the boundary: 44.9 m either side of the goals, 21.9 m up the ground. */
const ARC = { x: 44.9, y: 21.9 };
/** Lines keep their thickness where the boundary is drawn narrower. */
const EVEN = { vectorEffect: "non-scaling-stroke" } as const;

/** One end's goal square and posts, drawn for the top; the other end is the same turned over. */
function Goals({ className }: { className: string }) {
  return (
    <svg viewBox={`0 0 ${WIDE} 10`} className={`absolute inset-x-0 overflow-visible ${className}`}>
      <rect x={MID - 3.2} y="0.3" width="6.4" height="9" {...EVEN} />
      <g className="stroke-ink [stroke-width:0.9]">
        {POSTS.map(([x, h]) => <path key={x} d={`M${x} 0.3v${-h}`} />)}
      </g>
    </svg>
  );
}

/** The drawing behind the boxes, as long as their rows with both ends clear of them. In proportion where there is the
 * width for that; where there isn't it gets narrower, never cropped: the boundary and the arcs on it close in, and the
 * posts, squares and centre circle keep their shape. */
function Turf() {
  return (
    <div aria-hidden="true" className="absolute inset-x-0 -inset-y-1 md:-inset-y-[17px]">
      <div style={{ aspectRatio: `${WIDE} / ${LONG}` }}
           className="relative mx-auto h-full max-w-[calc(100%-4px)] fill-none stroke-turf-line [stroke-width:1.5px]
             md:[stroke-width:2.1px]">
        <svg viewBox={`0 0 ${WIDE} ${LONG}`} preserveAspectRatio="none"
             className="absolute inset-0 size-full overflow-visible">
          <ellipse cx={MID} cy={LONG / 2} rx={MID} ry={LONG / 2} className="fill-turf" {...EVEN} />
          <path d={`M${MID + ARC.x} ${ARC.y}A50 50 0 0 1 ${MID - ARC.x} ${ARC.y}`} {...EVEN} />
          <path d={`M${MID + ARC.x} ${LONG - ARC.y}A50 50 0 0 0 ${MID - ARC.x} ${LONG - ARC.y}`} {...EVEN} />
        </svg>
        <svg viewBox={`0 0 ${WIDE} 50`} className="absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-visible">
          <rect x={MID - 25} y="0" width="50" height="50" {...EVEN} />
          <circle cx={MID} cy="25" r="5" {...EVEN} />
          <circle cx={MID} cy="25" r="1.5" {...EVEN} />
        </svg>
        <Goals className="top-0" />
        <Goals className="bottom-0 rotate-180" />
      </div>
    </div>
  );
}

// Where each line goes. Phones: four columns of boxes, the field first, then the interchange with a column a line and
// the utility in the middle under it. From 768px: names, field, interchange side by side.
const FIELD_ROW = { DEF: "row-start-1 md:row-start-2", MID: "row-start-2 md:row-start-3",
  RUC: "row-start-3 md:row-start-4", FWD: "row-start-4 md:row-start-5" };
const NAME_ROW = { DEF: "md:row-start-2", MID: "md:row-start-3", RUC: "md:row-start-4", FWD: "md:row-start-5" };
const BENCH_PLACE = {
  DEF: "col-start-1 md:row-start-2", MID: "col-start-2 md:row-start-3",
  RUC: "col-start-3 md:row-start-4", FWD: "col-start-4 md:row-start-5",
};
const BENCH_FILL = { DEF: "bg-pos-def", MID: "bg-pos-mid", RUC: "bg-pos-ruc", FWD: "bg-pos-fwd" };

/** What goes in each place: boxes, or blocks in their shape while the page loads. */
type Places = { line: Line; field: ReactNode[][]; bench: ReactNode[] }[];

/** The ground and its rows: defenders at the top, each line's interchange beside it and the utility under the
 * forwards'. The ground is as long as the rows, so the boxes overhang its sides. In the page each line comes whole: its
 * name, field and interchange. */
export function GroundGrid({ lines, utility }: { lines: Places; utility: ReactNode }) {
  return (
    <div className="@container -mx-2.5 md:mx-0">
      <div className="grid grid-cols-[repeat(4,var(--w))] justify-center gap-x-(--gap) gap-y-3 [--gap:4px]
        [--w:min(8.5rem,calc((100cqw-12px)/4))]
        md:grid-cols-[5.25rem_minmax(0,1fr)_var(--w)] md:gap-x-3 md:gap-y-5 md:[--gap:8px]
        md:[--w:min(9.75rem,calc((100cqw-5.25rem-24px-24px)/5))] wide:gap-x-3.5 wide:[--gap:10px]">
        <div className="relative col-span-full row-start-1 row-end-5 md:col-span-1 md:col-start-2 md:row-start-2
          md:row-end-6">
          <Turf />
        </div>
        <h3 className="cond relative col-span-full row-start-5 mt-5 border-t-[1.5px] border-rule-strong pt-3 text-lg
          leading-none
          md:col-span-1 md:col-start-3 md:row-start-1 md:mt-0 md:-mb-2 md:border-0 md:pt-0">
          Interchange
        </h3>
        {lines.map(({ line, field, bench }) => (
          <section key={line} aria-label={LINE_NAMES[line]} className="contents">
            <h3 className={`cond sr-only md:not-sr-only md:col-start-1 md:self-center md:text-[15px] md:leading-none
              wide:text-lg wide:leading-none ${NAME_ROW[line]}`}>
              {LINE_NAMES[line]}
            </h3>
            <div className={`relative col-span-full flex flex-col gap-[5px] md:col-span-1 md:col-start-2 md:gap-[7px]
              ${FIELD_ROW[line]}`}>
              {field.map((across, r) => (
                <div key={r} className="flex justify-center gap-(--gap)">{across}</div>
              ))}
            </div>
            <div className={`relative row-start-6 md:col-start-3 ${BENCH_PLACE[line]}`}>
              <p aria-hidden="true" className={`cond mb-[5px] text-center text-[15px] leading-6 text-marker-ink
                ring-1 ring-pos-edge ring-inset md:hidden ${BENCH_FILL[line]}`}>{line}</p>
              <div className="flex flex-col gap-[5px] md:gap-[7px]">{bench}</div>
            </div>
          </section>
        ))}
        <section aria-label="Utility" className="relative col-span-full row-start-7 flex flex-col items-center md:col-span-1
          md:col-start-3 md:row-start-6 md:items-start">
          <h3 className="cond mb-[5px] self-stretch bg-ink text-center text-[15px] leading-6 text-ground md:mb-1
            md:bg-transparent md:text-left md:text-lg md:leading-none md:text-ink">Utility</h3>
          {utility}
        </section>
      </div>
    </div>
  );
}

/** The squad on the ground: each player a button that opens him, each empty place one that fills it. */
export function Ground({ view, round, show, selected, adding, outs, onOpen, onAdd }: {
  view: SquadView; round: number | undefined; show: Show; selected: string | null;
  /** Who the suggested trades would take out. */
  outs?: Set<string>;
  onOpen: ((id: string) => void) | null;
  /** The place being filled. */
  adding: Slot | null;
  onAdd: ((slot: Slot) => void) | null;
}) {
  const place = (slot: Slot) => function inPlace(b: Box | null, i: number) {
    return b ? <PlayerBox key={b.id} box={b} round={round} show={show} selected={b.id === selected}
                         out={outs?.has(b.id)} onOpen={onOpen} />
      : <EmptyBox key={`empty-${i}`} slot={slot} selected={slot === adding} onAdd={onAdd} />;
  };
  return (
    <GroundGrid
      lines={view.lines.map(({ line, field, bench }) => ({
        line, field: field.map((across) => across.map(place(line))), bench: bench.map(place(line)),
      }))}
      utility={place("UTIL")(view.utility, 0)}
    />
  );
}
