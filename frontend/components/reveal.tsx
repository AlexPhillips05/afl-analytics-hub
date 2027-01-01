"use client";

import type { ReactNode } from "react";

import { usePresence } from "@/components/use-presence";

/**
 * Opens and closes its content as the Working panel does: the grid row grows from 0fr while fading in (300ms
 * ease-out-quart, none under reduced motion). Closed, it is `hidden`; while it closes it is inert and out of the
 * accessibility tree. Starting open, it doesn't animate.
 */
export function Reveal({ id, open, className = "", children }: {
  id: string; open: boolean; className?: string; children: ReactNode;
}) {
  const { mounted, visible } = usePresence(open);
  return (
    <div id={id} hidden={!open && !mounted} inert={!open} aria-hidden={!open}
         className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out-quart motion-reduce:transition-none
           ${visible ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"} ${className}`}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
