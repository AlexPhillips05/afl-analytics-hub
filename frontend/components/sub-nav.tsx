"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** `short`: an optional label for phones (under 640px), so a long row fits without scrolling; the link keeps `label`
 * as its name. */
export type SubNavPage = { href: string; label: string; short?: string };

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
 */
export function SubNav({ label, pages, root }: { label: string; pages: SubNavPage[]; root: string }) {
  const pathname = usePathname();
  const box = useRef<HTMLElement>(null);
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

  const mask = maskFor(fade.start, fade.end);
  return (
    // The hairline is an inset shadow on the outer box, not a border, so the current page's underline covers it without
    // overflowing (a -1px margin would make the scroll box scroll by a pixel and show a scrollbar), and the fade masks
    // only the links, never the hairline.
    <div className="shadow-[inset_0_-1px_0_var(--rule)]">
      <nav ref={box} aria-label={label} className="overflow-x-auto"
           style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}>
        <ul className="flex gap-4 text-sm font-semibold whitespace-nowrap sm:gap-6">
          {pages.map(({ href, label: text, short }) => {
            const active = href === root ? pathname === root : pathname.startsWith(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-block border-b-[3px] focus-visible:-outline-offset-2 pt-2 pb-2 transition-colors duration-150 ${
                    active ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  {short && short !== text ? (
                    <>
                      <span aria-hidden="true" className="sm:hidden">{short}</span>
                      <span data-full className="max-sm:sr-only">{text}</span>
                    </>
                  ) : text}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
