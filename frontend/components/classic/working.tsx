"use client";

import { useEffect, useState } from "react";

/** Over the squad while the solver works: what it is doing, a bar that keeps moving and, from the third second, how
 * long it has been, so a slow phone never looks frozen. The status line says it to screen readers. */
export function Working({ text }: { text: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[3] flex justify-center">
      <div data-working="" className="sticky top-[38vh] mt-24 h-fit w-64 border-[1.5px] border-rule-strong bg-surface px-4
        py-3">
        <p className="flex justify-between gap-3 text-sm leading-5 font-semibold">
          {text}<span className="text-muted tabular-nums">{seconds >= 3 ? `${seconds} s` : ""}</span>
        </p>
        <div className="mt-2 h-1.5 overflow-hidden bg-rule"><div className="working-bar h-full w-1/3 bg-ink" /></div>
        <p className="mt-2 h-4 text-xs leading-4 text-muted">
          {seconds >= 3 ? "Older phones can take up to 20 seconds." : ""}
        </p>
      </div>
    </div>
  );
}
