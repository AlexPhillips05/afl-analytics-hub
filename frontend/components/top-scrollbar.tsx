"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * A wide scroll box with its sideways scrollbar also at the top, where it is in reach before scrolling down the page
 * (the box's own scrollbar sits below a tall sheet). The top bar mirrors the box's width and stays in step with it both
 * ways; it shows only when the box is wider than its view. The box keeps its own scrollbars (it may scroll down too),
 * touch, wheel and keyboard scrolling; the top bar is a mouse affordance, hidden from assistive tech.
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
  // Which side started the current scroll, so mirroring it doesn't echo back.
  const leader = useRef<"box" | "bar" | null>(null);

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
    if (leader.current && leader.current !== from) {
      leader.current = null;
      return;
    }
    leader.current = from;
    target.scrollLeft = source.scrollLeft;
    requestAnimationFrame(() => {
      leader.current = null;
    });
  };

  return (
    <>
      <div ref={bar} aria-hidden="true" data-top-scrollbar="" onScroll={() => follow("bar")}
           className={`${edge} overflow-x-auto overflow-y-hidden ${wide ? "" : "hidden"}`}>
        <div style={{ width, height: 1 }} />
      </div>
      <div ref={box} onScroll={() => follow("box")} className={className}>
        {children}
      </div>
    </>
  );
}
