import { isPale, readableTextOn } from "@/lib/color";
import type { Team } from "@/lib/teams";

/**
 * A club's code on a 48x28px field of its colour (the ladder's club column, a round's byes). Decorative: whoever
 * uses it names the club in text too. `compactOnPhone` drops it to the 36x20px chip size (12px code) below 640px; `small` uses that size at every width.
 */
export function ClubSwatch({ club, compactOnPhone = false, small = false }: {
  club: Team; compactOnPhone?: boolean; small?: boolean;
}) {
  const size = small ? "h-5 w-9 text-xs" : compactOnPhone ? "h-5 w-9 text-xs sm:h-7 sm:w-12 sm:text-base" : "h-7 w-12 text-base";
  return (
    <span
      className={`cond inline-flex ${size} shrink-0 items-center justify-center leading-none`}
      style={{
        background: club.colour,
        color: readableTextOn(club.colour),
        boxShadow: `inset 0 0 0 1px ${isPale(club.colour) ? "var(--field-edge-pale)" : "var(--field-edge)"}`,
      }}
      aria-hidden="true"
    >
      {club.code}
    </span>
  );
}
