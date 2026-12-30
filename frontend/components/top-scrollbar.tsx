"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * A wide scroll box with its sideways scrollbar also at the top, where it is in reach before scrolling down the page
 * (the box's own scrollbar sits below a tall sheet). The top bar mirrors the box's width and stays in step with it both
 * ways; it shows only when the box is wider than its view. The box keeps its own scrollbars (it may scroll down too),
 * touch, wheel and keyboard scrolling; the top bar is a mouse affordance, hidden from assistive tech and not shown on
 * touch screens (their scrollbars can't be dragged).
 *
 * Its strip is always there, bar or not: whether the box is wide is only known once the page's code runs, and a bar
 * that made its own room pushed the table down then. A click under way at that moment was lost (pressed on a button,
 * let go on whatever had moved under the pointer).
 *
 * `edge` is the box's own negative margin (the sheet bleeds to the screen edge on phones), so the bar lines up with it.
 */
export function TopScrollbar({ className, edge = "", children }: {
  className: string; edge?: string; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [wide, setWide] = useState(false);
  // The last position mirrored, and the side it was written to: that side's own scroll event is an echo, not a scroll
  // to follow. It can arrive after the other side has moved on, so it is told by its position, not by timing: following
  // it wrote an old position back into the box mid-swipe.
  const mirrored = useRef<{ side: "box" | "bar"; left: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setWidth(el.scrollWidth);
      setWide(el.scrollWidth > el.clientWidth + 1);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    const watch = () => {
      observer.disconnect();
      observer.observe(el);
      for (const child of Array.from(el.children)) observer.observe(child);
      measure();
    };
    watch();
    // A remounted child (a new table) is a new element: watch it instead.
    const children = new MutationObserver(watch);
    children.observe(el, { childList: true });
    return () => {
      observer.disconnect();
      children.disconnect();
    };
  }, []);

  const follow = (from: "box" | "bar") => {
    const source = from === "box" ? box.current : bar.current;
    const target = from === "box" ? bar.current : box.current;
    if (!source || !target) return;
    if (mirrored.current?.side === from && Math.abs(mirrored.current.left - source.scrollLeft) < 1) return;
    target.scrollLeft = source.scrollLeft;
    // Read back: the browser may round or clamp what was written.
    mirrored.current = { side: from === "box" ? "bar" : "box", left: target.scrollLeft };
  };

  return (
    <div className="min-w-0">
      {/* 18px: the tallest usual scrollbar (Windows, 17px) and the bar's 1px content. */}
      <div data-top-scrollbar-strip="" className={`${edge} flex h-[18px] flex-col justify-end pointer-coarse:hidden`}>
        <div ref={bar} aria-hidden="true" data-top-scrollbar="" onScroll={() => follow("bar")}
             className={`overflow-x-auto overflow-y-hidden ${wide ? "" : "hidden"}`}>
          <div style={{ width, height: 1 }} />
        </div>
      </div>
      <div ref={box} onScroll={() => follow("box")} className={className}>
        {children}
      </div>
    </div>
  );
}
