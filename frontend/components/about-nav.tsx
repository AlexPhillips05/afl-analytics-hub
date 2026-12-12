"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const ABOUT_PAGES = [
  { href: "/about", label: "The model" },
  { href: "/about/ladder", label: "Ladder" },
  { href: "/about/brownlow", label: "Brownlow" },
  { href: "/about/fantasy", label: "Fantasy" },
];

/**
 * Moves between the About pages: a quieter take on the header's navigation, on the ground. Graphite labels turn ink
 * on hover; the current page is ink with a 3px ink underline flush with the hairline under the row. Scrolls sideways
 * if it runs out of room on a phone.
 */
export function AboutNav() {
  const pathname = usePathname();
  return (
    // The hairline is an inset shadow, not a border, so the current page's underline covers it without overflowing
    // (a -1px margin would make the scroll box scroll by a pixel and show a scrollbar).
    <nav aria-label="About" className="overflow-x-auto shadow-[inset_0_-1px_0_var(--rule)]">
      <ul className="flex gap-6 text-sm font-semibold whitespace-nowrap">
        {ABOUT_PAGES.map(({ href, label }) => {
          const active = href === "/about" ? pathname === "/about" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`inline-block border-b-[3px] focus-visible:-outline-offset-2 pt-2 pb-2 transition-colors duration-150 ${
                  active ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
