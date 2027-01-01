"use client";

import { useId, useState, type ReactNode } from "react";

import { ChevronIcon } from "@/components/icons";

/**
 * One game row's layout plus its "Working" disclosure. Server-rendered slots come in as props; only the open/closed
 * state lives in the browser. Phones stack when/where (with the Working toggle at its right), the fields, then the
 * tip, inset 40px to line up with the bar; from lg (1024px; any narrower squeezes the bar) it is one ruled row, the toggle last. The lg columns keep the
 * tips table's widths: the tip (18rem) and toggle (5rem) columns plus their gap make the 24rem tip column.
 */
export function RowDisclosure({
  meta,
  fields,
  tip,
  panel,
}: {
  meta: ReactNode;
  fields: ReactNode;
  tip: ReactNode;
  panel: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2.5 py-3 lg:grid-cols-[11.5rem_minmax(0,1fr)_18rem_5rem] lg:gap-y-0 lg:py-2">
        <div className="col-start-1 row-start-1">{meta}</div>
        <div className="col-span-2 row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1">{fields}</div>
        <div className="col-span-2 row-start-3 flex min-w-0 items-center gap-3 pl-10 lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:pl-2">
          {tip}
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="col-start-2 row-start-1 flex h-9 shrink-0 items-center gap-1 justify-self-end px-1 text-sm font-semibold text-muted transition-colors duration-150 hover:text-ink aria-expanded:text-ink lg:col-start-4"
        >
          Working
          <ChevronIcon className={`size-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      <div
        id={panelId}
        inert={!open}
        className={`relative z-[2] grid transition-[grid-template-rows] duration-300 ease-out-quart motion-reduce:transition-none ${
          open ? "grid-rows-[1fr] pb-3" : "grid-rows-[0fr]"
        }`}
      >
        <div className="min-h-0 overflow-hidden">{panel}</div>
      </div>
    </>
  );
}
