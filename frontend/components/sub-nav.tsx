"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { ChevronIcon } from "@/components/icons";
import { usePresence } from "@/components/use-presence";

export type SubNavPage = { href: string; label: string };

/** Sections with more pages than this fold into one line on phones and tablets (below lg, as the header does): a row would hide some of them off-screen. */
const ROW_MAX = 4;

// Fades a side of the row to the ground where more links lie past it, so a clipped link reads as "scroll", not a cut.
const FADE = "2rem";
function maskFor(start: boolean, end: boolean) {
  if (!start && !end) return undefined;
  const from = start ? `transparent, #000 ${FADE}` : "#000";
  const to = end ? `#000 calc(100% - ${FADE}), transparent` : "#000";
  return `linear-gradient(to right, ${from}, ${to})`;
}

/**
 * Moves between a section's pages: a quieter take on the header's navigation, on the ground. Graphite labels turn
 * ink on hover; the current page is ink with a 3px ink underline flush with the hairline under the row. Scrolls
 * sideways if it runs out of room on a phone: the current page is scrolled into view, and a side with more links past
 * it fades out. `root` (the section's first page) is current only on its own path.
 * More than ROW_MAX pages fold below lg into one line, the current page's name, which opens the rest in place, two
 * across; choosing a page or Escape closes it.
 */
export function SubNav({ label, pages, root }: { label: string; pages: SubNavPage[]; root: string }) {
  const pathname = usePathname();
  const box = useRef<HTMLElement>(null);
  // Open for the page it was opened on, so going to another closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const [fade, setFade] = useState({ start: false, end: false });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const current = el.querySelector<HTMLElement>("[aria-current=page]");
    if (current && el.scrollWidth > el.clientWidth + 1) {
      const view = el.getBoundingClientRect();
      const link = current.getBoundingClientRect();
      if (link.right > view.right) el.scrollLeft += link.right - view.right;
      else if (link.left < view.left) el.scrollLeft -= view.left - link.left;
    }
    const measure = () => {
      const over = el.scrollWidth > el.clientWidth + 1;
      const start = over && el.scrollLeft > 1;
      const end = over && el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setFade((f) => (f.start === start && f.end === end ? f : { start, end }));
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    // The list's width changes when the web font loads, without the nav resizing.
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [pathname]);

  const folds = pages.length > ROW_MAX;
  const { mounted, visible } = usePresence(open);
  const isCurrent = (href: string) => (href === root ? pathname === root : pathname.startsWith(href));
  const mask = maskFor(fade.start, fade.end);
  return (
    // The hairline is an inset shadow on the outer box, not a border, so the current page's underline covers it without
    // overflowing (a -1px margin would make the scroll box scroll by a pixel and show a scrollbar), and the fade masks
    // only the links, never the hairline.
    <div className="shadow-[inset_0_-1px_0_var(--rule)]">
      <nav ref={box} aria-label={label} className="overflow-x-auto"
           style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
           onKeyDown={(e) => { if (open && e.key === "Escape") { setOpenOn(null); button.current?.focus(); } }}>
        {folds ? (
          <button ref={button} type="button" aria-expanded={open} aria-controls={listId}
                  onClick={() => setOpenOn(open ? null : pathname)}
                  className={`flex h-11 w-full items-center justify-between text-sm font-semibold focus-visible:outline-2
                    focus-visible:-outline-offset-2 focus-visible:outline-focus lg:hidden ${
                    open ? "shadow-[inset_0_-1px_0_var(--rule)]" : ""}`}>
            <span className="flex h-full items-center border-b-[3px] text-base border-ink pt-[3px]">
              {pages.find((p) => isCurrent(p.href))?.label ?? label}
            </span>{" "}
            <span className="flex items-center gap-2 text-muted">
              {`${label} pages`}
              <ChevronIcon className={`mr-1 size-3.5 transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
            </span>
          </button>
        ) : null}
        {/* Below lg folded pages open and close as components/reveal.tsx does, in max-lg classes: from lg this same list is
            the always-visible row, so it can't be `hidden` or `inert`. */}
        <div id={listId} className={folds ? `max-lg:grid max-lg:motion-safe:transition-[grid-template-rows,opacity,visibility]
          max-lg:motion-safe:duration-300 max-lg:motion-safe:ease-out-quart ${
          visible ? "max-lg:grid-rows-[1fr]" : "max-lg:invisible max-lg:grid-rows-[0fr] max-lg:opacity-0"} ${
          open ? "" : "max-lg:pointer-events-none"} ${open || mounted ? "" : "max-lg:hidden"}` : undefined}>
          <div className={folds ? "max-lg:min-h-0 max-lg:overflow-hidden" : undefined}>
            <ul className={`flex text-sm font-semibold whitespace-nowrap ${
              folds ? "max-lg:grid max-lg:grid-cols-2 max-lg:py-1 lg:gap-6" : "gap-4 sm:gap-6"}`}>
              {pages.map(({ href, label: text }) => {
                const active = isCurrent(href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpenOn(null)}
                      className={`flex focus-visible:-outline-offset-2 transition-colors duration-150 ${
                        folds ? "max-lg:h-11 max-lg:items-center" : ""} ${active ? "text-ink" : "text-muted hover:text-ink"}`}
                    >
                      {/* The underline is the label's width; the link fills its grid cell, so the tap target is the cell. */}
                      <span className={`border-b-[3px] pt-2 pb-2 ${folds ? "max-lg:pt-[3px] max-lg:pb-0" : ""} ${
                        active ? "border-ink" : "border-transparent"}`}>
                        {text}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </nav>
    </div>
  );
}
