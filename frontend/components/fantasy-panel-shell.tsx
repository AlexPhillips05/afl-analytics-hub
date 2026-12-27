"use client";

import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";

import { useFantasyPanels } from "@/components/fantasy-panel-slot";
import { CrossIcon } from "@/components/icons";

/** The board row's name link for a player (it carries this attribute so focus can go back to it). */
export const playerLinkSelector = (playerId: string) => `[data-player-link="${CSS.escape(playerId)}"]`;

function focusRowLink(playerId: string) {
  document.querySelector<HTMLElement>(playerLinkSelector(playerId))?.focus();
}

/**
 * The open player's panel: focus moves into it when it opens (and it scrolls into view); Escape or the close link go
 * back to the board without `player` and hand focus back to the row's name link, which stays in the page.
 */
export function FantasyPanelShell({ id, playerId, label, closeHref, children }: {
  id: string; playerId: string; label: string; closeHref: string; children: ReactNode;
}) {
  const router = useRouter();
  const panels = useFantasyPanels();
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView?.({ block: "nearest" });
  }, [playerId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Through the board's panels when there are any, so the panel collapses at once.
      if (panels) panels.go(closeHref, null);
      else router.push(closeHref, { scroll: false });
      focusRowLink(playerId);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router, closeHref, playerId, panels]);

  return (
    <section id={id} ref={ref} tabIndex={-1} aria-label={label}
             className="relative flex flex-col gap-5 bg-surface px-4 py-4 outline-none md:px-6">
      <Link href={closeHref} scroll={false}
            onClick={(e) => {
              if (panels && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                panels.go(closeHref, null);
              }
              focusRowLink(playerId);
            }}
            className="absolute top-2 right-2 flex h-9 items-center gap-1 px-1 text-sm font-semibold text-muted
              transition-colors duration-150 hover:text-ink">
        Close
        <CrossIcon className="size-3.5" />
      </Link>
      {children}
    </section>
  );
}
