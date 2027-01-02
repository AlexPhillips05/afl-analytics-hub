"use client";

import { useEffect, useRef } from "react";

/** Marks a block whose heading (or itself) takes focus when the pressed button in it goes. */
export const FOCUS_HOME = { "data-focus-home": "" };

/** Keeps the keyboard's place in what it wraps: when the focused element is taken away or disabled and nothing else
 * took focus, it goes to the heading of the block it was in, or to `[data-focus-area]` where the block went too or
 * there is none. Without it, focus falls to the top of the page. */
export function KeepFocus({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current!;
    let last: { at: Element; home: HTMLElement | null } | null = null;
    const onIn = (e: FocusEvent) => {
      const at = e.target as Element;
      last = { at, home: at.closest<HTMLElement>("[data-focus-home]") };
    };
    // Left on purpose, as by a press elsewhere, and not because it was taken away.
    const onOut = (e: FocusEvent) => queueMicrotask(() => {
      if (last?.at === e.target && last.at.isConnected && document.activeElement !== last.at) last = null;
    });
    const watch = new MutationObserver(() => {
      if (!last || (last.at.isConnected && !last.at.matches(":disabled"))) return;
      const { at, home } = last;
      last = null;
      const now = document.activeElement;
      if (now && now !== document.body && now !== at) return;
      const to = home?.isConnected ? home.querySelector<HTMLElement>("h2[tabindex]") ?? home
        : el.querySelector<HTMLElement>("[data-focus-area]");
      to?.focus({ preventScroll: true });
    });
    el.addEventListener("focusin", onIn);
    el.addEventListener("focusout", onOut);
    watch.observe(el, { childList: true, subtree: true, attributeFilter: ["disabled"] });
    return () => {
      watch.disconnect();
      el.removeEventListener("focusin", onIn);
      el.removeEventListener("focusout", onOut);
    };
  }, []);
  return <div ref={root} className="contents">{children}</div>;
}
