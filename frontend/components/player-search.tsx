"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { CrossIcon, SearchIcon } from "@/components/icons";
import { SEARCH_MAX } from "@/lib/fantasy";

/** How long typing pauses before the search updates the board. */
const SEARCH_DELAY_MS = 250;

/**
 * Player search (Rankings and Player trends): as you type, the board narrows to players whose name contains every word (case and accents
 * ignored); on Rankings each stays at his overall rank. Lives in the URL (`q`), updated in place (no history entry per keystroke).
 */
export function PlayerSearch({ q: urlQ, hrefFor, className }: {
  q: string | undefined; hrefFor: (q: string | undefined) => string; className: string;
}) {
  const router = useRouter();
  const [text, setText] = useState(urlQ ?? "");
  // The last search this box sent, and the URL's search as last seen: a URL change the box didn't send (Clear search,
  // Back) resets the text; its own don't, so a keystroke made while the URL catches up is kept.
  const [sent, setSent] = useState(urlQ);
  const [seen, setSeen] = useState(urlQ);
  if (urlQ !== seen) {
    setSeen(urlQ);
    if (urlQ !== sent) {
      setText(urlQ ?? "");
      setSent(urlQ);
    }
  }
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const q = text.trim().slice(0, SEARCH_MAX) || undefined;
    if (q === urlQ) return;
    const timer = window.setTimeout(() => {
      setSent(q);
      router.replace(hrefFor(q), { scroll: false });
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text, urlQ, hrefFor, router]);
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-xs font-semibold text-muted">Search players</label>
      <span className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted" />
        <input
          ref={input}
          id={id}
          type="search"
          value={text}
          maxLength={SEARCH_MAX}
          autoComplete="off"
          spellCheck={false}
          placeholder="Name"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape" && text) { e.preventDefault(); setText(""); } }}
          // The browser's own clear button is hidden (globals.css): ours below is the site's drawn cross.
          className="h-10 w-full min-w-0 border-[1.5px] border-rule-strong bg-surface pr-9 pl-8 text-sm font-semibold
            text-ink transition-colors duration-150 placeholder:font-normal placeholder:text-muted hover:bg-ground
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
        {text ? (
          <button type="button" aria-label="Clear search" title="Clear search"
                  onClick={() => { setText(""); input.current?.focus(); }}
                  className="absolute top-1/2 right-1 flex size-8 -translate-y-1/2 items-center justify-center text-muted
                    transition-colors duration-150 hover:text-ink focus-visible:outline-2
                    focus-visible:outline-offset-[-2px] focus-visible:outline-focus">
            <CrossIcon className="size-3.5" />
          </button>
        ) : null}
      </span>
    </div>
  );
}
