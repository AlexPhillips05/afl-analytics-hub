"use client";

import { useRouter } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";

/**
 * In-page navigation for the count sheet's cells. There are up to 1,100 of them, so each is a plain anchor marked
 * `data-sheet-link` and this one handler does what next/link would. As next/link, every cell that scrolled into view
 * prefetched its own URL (hundreds of requests for one swipe across the rounds), which made phones stutter.
 * New-tab clicks are left to the browser. `contents`: the wrapper takes no part in the layout.
 */
export function SheetLinks({ children }: { children: ReactNode }) {
  const router = useRouter();
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = (e.target as Element).closest("a[data-sheet-link]")?.getAttribute("href");
    if (!href) return;
    e.preventDefault();
    router.push(href);
  };
  return <div className="contents" onClick={onClick}>{children}</div>;
}
