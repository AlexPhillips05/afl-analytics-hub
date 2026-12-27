"use client";

import Link from "@/components/link";

import { useFantasyPanels } from "@/components/fantasy-panel-slot";
import { ChevronIcon } from "@/components/icons";
import { fantasyHref, type FantasyParams } from "@/lib/fantasy";

/**
 * The chevron that opens a player's panel (as the tips page's Working toggle): a link, since the open player lives in
 * the URL (`?player=`). It points down when closed and turns up when open, and the open one closes the panel. It
 * carries `data-player-link`, so Escape hands focus back to it. Muted, ink on hover and while open.
 */
export function FantasyPlayerToggle({ playerId, name, params, open, className = "" }: {
  playerId: string; name: string; params: FantasyParams; open: boolean;
  /** Extra placement classes (the board's pinned cell lets it into its right padding on phones). */
  className?: string;
}) {
  // On the board the toggle answers at once (the panel's slot opens while his details load); elsewhere it is a link.
  const panels = useFantasyPanels();
  const shown = panels ? panels.openPlayer === playerId : open;
  const href = fantasyHref(params, { player: shown ? undefined : playerId });
  return (
    <Link
      href={href}
      scroll={false}
      onClick={(e) => {
        if (!panels || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        panels.go(href, shown ? null : playerId);
      }}
      data-player-link={playerId}
      aria-expanded={shown}
      aria-controls={shown ? `fantasy-player-${playerId}` : undefined}
      aria-label={`${name}: ${shown ? "hide" : "show"} details`}
      title={shown ? "Hide details" : "Show details"}
      className={`flex size-6 shrink-0 items-center justify-center text-muted transition-colors duration-150
        hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus
        aria-expanded:text-ink sm:size-7 ${className}`}
    >
      <ChevronIcon aria-hidden="true"
                   className={`size-3.5 transition-transform duration-200 motion-reduce:transition-none ${
                     shown ? "rotate-180" : ""}`} />
    </Link>
  );
}
