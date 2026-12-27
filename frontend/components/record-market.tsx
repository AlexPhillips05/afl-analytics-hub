"use client";

import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";

import Link from "@/components/link";

import { ArrowIcon, ChevronIcon } from "@/components/icons";

const STORAGE_KEY = "btp-record-bookmakers";

// localStorage as an external store (as scale-switch.tsx), so the choice survives a reload and the server renders it hidden.
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
function readShown(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "show";
  } catch {
    return false;
  }
}
function setShown(shown: boolean) {
  try {
    if (shown) localStorage.setItem(STORAGE_KEY, "show");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the choice still applies until the page is left.
  }
  listeners.forEach((l) => l());
}

function Toggle({ shown, controls }: { shown: boolean; controls: string }) {
  return (
    <button type="button" aria-expanded={shown} aria-controls={shown ? controls : undefined}
            onClick={() => setShown(!shown)} title="Squiggle's consensus of bookmakers' odds, on the same games"
            className="cond flex cursor-pointer items-center gap-1 text-left text-sm tracking-wide text-band-muted
              transition-colors duration-150 hover:text-band-ink focus-visible:outline-2 focus-visible:outline-offset-2
              focus-visible:outline-band-ink">
      Bookmakers
      <span className="sr-only">{shown ? " (hide their record)" : " (show their record)"}</span>
      <ChevronIcon className={`size-3.5 transition-transform duration-200 ${shown ? "rotate-180" : ""}`} />
    </button>
  );
}

function MeasureLink({ className = "" }: { className?: string }) {
  return (
    <Link href="/about#how-we-measure"
          className={`flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap text-band-ink underline-offset-4
            hover:underline ${className}`}>
      How we measure
      <ArrowIcon className="size-3.5" />
    </Link>
  );
}

const EASE = "duration-300 ease-out-quart motion-reduce:transition-none";
const DURATION_MS = 300;

/**
 * Presence for an animated reveal: `mounted` while the content is in the page, `visible` while it is shown. Opening
 * mounts first and shows on the next frame (so the transition runs from the closed state); closing hides, then
 * unmounts once the transition has run (at once under reduced motion). Closed content is out of the page, so it never
 * widens the bar's columns.
 */
function usePresence(open: boolean) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(open);
  useEffect(() => {
    // Every update runs in a frame or timer callback: mount, then show a frame later; hide, then unmount after the run.
    let inner = 0;
    let timer = 0;
    const outer = requestAnimationFrame(() => {
      if (open) {
        setMounted(true);
        inner = requestAnimationFrame(() => setVisible(true));
      } else {
        setVisible(false);
        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        timer = window.setTimeout(() => setMounted(false), reduced ? 0 : DURATION_MS);
      }
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
      window.clearTimeout(timer);
    };
  }, [open]);
  return { mounted, visible };
}

/**
 * The record bar after our record: "How we measure" and the bookmakers' record (hidden by default; a button shows it,
 * remembered per browser). Two placements, one shown by CSS:
 * - phones and tablets (below 1024px): a line of its own, the button and the link side by side, the figures revealing
 *   under them;
 * - from 1024px: the link over the button in the bar's last column, so a collapsed bar is one line; opened, the
 *   figures form a second row in our columns under a plain "Bookmakers" label (the button stays where it was pressed).
 * Opening and closing animate as the Working panel does (300ms ease-out-quart, none under reduced motion): the figures
 * are in the page only while open or animating (`usePresence`; inert and hidden from screen readers as they close) and
 * fade while growing in: by height below 1024px, and from 1024px by the bar's second grid row growing from 0fr
 * (record-bar.tsx reads `data-bookmakers-open` with :has()).
 * `figures` is the bookmakers' Figures (null: no market record, so only the link).
 */
export function RecordTail({ figures }: { figures: ReactNode | null }) {
  const shown = useSyncExternalStore(subscribe, readShown, () => false);
  const id = useId();
  const open = shown && figures !== null;
  const { mounted, visible } = usePresence(open);
  const closed = { "aria-hidden": !open, inert: !open } as const;
  return (
    <>
      {/* Below 1024px a two-column grid: the button and the link share a line, the figures reveal under them. */}
      <div className="grid w-full grid-cols-[1fr_auto] items-center gap-x-8 lg:hidden">
        {figures !== null ? (
          <div role={open ? "group" : undefined} aria-label={open ? "Bookmakers" : undefined} className="contents">
            <span className="col-start-1 row-start-1"><Toggle shown={open} controls={`${id}-narrow`} /></span>
            <div id={`${id}-narrow`} {...closed}
                 className={`col-span-2 row-start-2 grid transition-[grid-template-rows,opacity] ${EASE}
                   ${visible ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
              <div className="min-h-0 overflow-hidden">
                {/* Sized to its content as ours is, so the two records' columns line up on phones. */}
                <div className="pt-2 [&_dl]:w-fit">{mounted ? figures : null}</div>
              </div>
            </div>
          </div>
        ) : null}
        <MeasureLink className="col-start-2 row-start-1 justify-self-end" />
      </div>
      <div className="hidden lg:col-start-[-2] lg:row-start-1 lg:flex lg:flex-col lg:items-end lg:gap-1">
        <MeasureLink />
        {figures !== null ? <Toggle shown={open} controls={`${id}-wide`} /> : null}
      </div>
      {figures !== null ? (
        // From 1024px: the bar's second row (0fr closed); every item clips to it and fades.
        <div role={open ? "group" : undefined} aria-label={open ? "Bookmakers" : undefined} {...closed}
             data-bookmakers-open={visible ? "" : undefined}
             className={`hidden lg:contents [&>*]:min-h-0 [&>*]:overflow-hidden [&_dl]:min-h-0 [&_dl]:overflow-hidden
               [&_dl]:transition-opacity [&_dl]:duration-300 [&_dl]:ease-out-quart motion-reduce:[&_dl]:transition-none
               ${visible ? "[&_dl]:opacity-100" : "[&_dl]:opacity-0"}`}>
          <span className={`cond col-start-1 text-sm tracking-wide text-band-muted transition-opacity ${EASE}
            ${visible ? "opacity-100" : "opacity-0"}`}>Bookmakers</span>
          <div id={`${id}-wide`} className="contents">{mounted ? figures : null}</div>
        </div>
      ) : null}
    </>
  );
}
