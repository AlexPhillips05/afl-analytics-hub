"use client";

import { useId, useState, type ReactNode } from "react";

import { ChevronIcon } from "@/components/icons";

/**
 * One game row's layout plus its "Working" disclosure. Server-rendered slots come in as props; only the open/closed
 * state lives in the browser. Phones stack when/where, the fields, then the tip; from md it is one ruled row.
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
      <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2.5 py-3 md:grid-cols-[11.5rem_minmax(0,1fr)_22rem] md:gap-y-0 md:py-2">
        <div className="col-span-2 md:col-span-1">{meta}</div>
        <div className="col-span-2 md:col-span-1">{fields}</div>
        <div className="col-span-2 flex items-center gap-3 md:col-span-1 md:pl-2">
          {tip}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((o) => !o)}
            className="ml-auto flex h-9 shrink-0 items-center gap-1 px-1 text-sm font-semibold text-muted transition-colors duration-150 hover:text-ink aria-expanded:text-ink"
          >
            Working
            <ChevronIcon className={`size-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
          </button>
        </div>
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
